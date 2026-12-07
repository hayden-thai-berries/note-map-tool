//! AI in the desktop app. The page builds the request (prompt, limits) and checks the answer; this module only adds the key and calls the provider.
//! The key lives in the system keychain. It is never returned to the page, never logged, and never part of an error message.
//! Only two provider addresses can ever be called, fixed here; the page chooses no URL.
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::time::Duration;

pub const MAX_OUT_TOKENS: u32 = 4000;
const MAX_SYSTEM_CHARS: usize = 20_000;
const MAX_USER_CHARS: usize = 60_000;

pub struct Provider { pub name: &'static str, pub label: &'static str, pub base: &'static str, pub model: &'static str }
/// The allow-list. Nothing outside it is ever called.
pub const PROVIDERS: [Provider; 2] = [
    Provider { name: "claude", label: "Claude", base: "https://api.anthropic.com", model: "claude-sonnet-5-5" },
    Provider { name: "deepseek", label: "DeepSeek", base: "https://api.deepseek.com", model: "deepseek-flash" },
];
pub fn provider(name: &str) -> Option<&'static Provider> { PROVIDERS.iter().find(|p| p.name == name) }

/// Where the key is kept. The real one is the OS keychain; tests use memory.
pub trait KeyStore {
    fn get(&self) -> Option<String>;
    fn set(&self, key: &str) -> Result<(), String>;
    fn delete(&self) -> Result<(), String>;
}
/// What the OS calls the place the key lives, for the words in the AI settings (from `std::env::consts::OS`, not the user agent).
pub fn key_store_label_for(os: &str) -> &'static str {
    match os { "macos" => "macOS Keychain", "windows" => "Windows Credential Manager", _ => "system keychain" }
}
pub fn key_store_label() -> &'static str { key_store_label_for(std::env::consts::OS) }
pub struct Keychain;
impl Keychain {
    fn entry() -> Result<keyring::Entry, String> { keyring::Entry::new("app.sheetsmap.desktop", "ai-api-key").map_err(|_| "The keychain is not available.".to_string()) }
}
impl KeyStore for Keychain {
    fn get(&self) -> Option<String> { Self::entry().ok()?.get_password().ok().filter(|k| !k.trim().is_empty()) }
    fn set(&self, key: &str) -> Result<(), String> { Self::entry()?.set_password(key).map_err(|_| "Could not save the key in the keychain.".to_string()) }
    fn delete(&self) -> Result<(), String> {
        match Self::entry()?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(_) => Err("Could not remove the key from the keychain.".to_string()) }
    }
}

/// What is kept next to the settings (not secret): which provider and an optional model name.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq, Default)]
pub struct Config { pub provider: String, #[serde(default)] pub model: Option<String> }
pub fn read_config(path: &Path) -> Option<Config> { serde_json::from_slice(&std::fs::read(path).ok()?).ok().filter(|c: &Config| provider(&c.provider).is_some()) }
pub fn write_config(path: &Path, cfg: &Config) -> Result<(), String> {
    if let Some(dir) = path.parent() { std::fs::create_dir_all(dir).map_err(|e| e.to_string())?; }
    std::fs::write(path, serde_json::to_vec_pretty(cfg).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

/// What the page may know: on or off, the provider's name and, when off, what to fix. Never the key or the model.
#[derive(Serialize, Debug)]
pub struct Status { pub on: bool, pub provider: Option<String>, pub label: Option<String>, #[serde(skip_serializing_if = "Option::is_none")] pub problem: Option<String> }
pub fn status(cfg: Option<&Config>, store: &dyn KeyStore) -> Status {
    let off = |problem: &str| Status { on: false, provider: None, label: None, problem: Some(problem.to_string()) };
    match cfg.and_then(|c| provider(&c.provider)) {
        None => off("AI is not set up. Open AI settings, choose Claude or DeepSeek and paste your API key."),
        Some(p) if store.get().is_none() => Status { provider: Some(p.name.into()), label: Some(p.label.into()), ..off("There is no API key yet. Open AI settings and paste your key.") },
        Some(p) => Status { on: true, provider: Some(p.name.into()), label: Some(p.label.into()), problem: None },
    }
}

fn scrub(text: &str, key: &str) -> String { if key.is_empty() { text.to_string() } else { text.replace(key, "***") } }

/// One request to `base` (the allow-listed address, or a fake in tests). Every error is a plain sentence without the key.
fn complete(base: &str, name: &str, model: &str, key: &str, system: &str, user: &str, max_tokens: u32) -> Result<String, String> {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(60)).build();
    let (url, req, body) = if name == "claude" {
        (format!("{base}/v1/messages"), agent.post(&format!("{base}/v1/messages")).set("x-api-key", key).set("anthropic-version", "2023-06-01"),
         serde_json::json!({ "model": model, "max_tokens": max_tokens, "system": system, "messages": [{ "role": "user", "content": user }] }))
    } else {
        (format!("{base}/chat/completions"), agent.post(&format!("{base}/chat/completions")).set("Authorization", &format!("Bearer {key}")),
         serde_json::json!({ "model": model, "max_tokens": max_tokens, "stream": false, "thinking": { "type": "disabled" }, "messages": [{ "role": "system", "content": system }, { "role": "user", "content": user }] }))
    };
    let _ = url;
    let resp = match req.send_json(body) {
        Ok(r) => r,
        Err(ureq::Error::Status(code, _)) => return Err(match code {
            401 | 403 => format!("The provider refused the API key (HTTP {code}). Check the key in AI settings."),
            429 => "The provider says too many requests or no credit left (HTTP 429).".to_string(),
            _ => format!("The provider answered with an error (HTTP {code})."),
        }),
        Err(e) => return Err(format!("Could not reach the provider: {}", scrub(&e.to_string(), key))),
    };
    let data: serde_json::Value = resp.into_json().map_err(|_| "The provider's answer was not understood.".to_string())?;
    let text = if name == "claude" {
        data["content"].as_array().map(|a| a.iter().filter(|b| b["type"] == "text").filter_map(|b| b["text"].as_str()).collect::<String>()).unwrap_or_default()
    } else {
        data["choices"][0]["message"]["content"].as_str().unwrap_or_default().to_string()
    };
    if text.trim().is_empty() { return Err("The provider returned an empty answer.".into()); }
    Ok(text)
}

#[derive(Serialize, Debug)]
pub struct Sent { pub ok: bool, pub text: String, pub provider: String, pub label: String }

fn send_to(base_for: &dyn Fn(&Provider) -> String, cfg: Option<&Config>, store: &dyn KeyStore, system: &str, user: &str, max_tokens: Option<u32>) -> Result<Sent, String> {
    let st = status(cfg, store);
    if !st.on { return Err(st.problem.unwrap_or_default()); }
    if system.trim().is_empty() || user.trim().is_empty() || system.chars().count() > MAX_SYSTEM_CHARS || user.chars().count() > MAX_USER_CHARS { return Err("The request was not understood.".into()); }
    let (cfg, key) = (cfg.unwrap(), store.get().unwrap_or_default());
    let p = provider(&cfg.provider).unwrap();
    let model = cfg.model.as_deref().map(str::trim).filter(|m| !m.is_empty()).unwrap_or(p.model);
    let limit = max_tokens.filter(|n| *n > 0 && *n <= MAX_OUT_TOKENS).unwrap_or(MAX_OUT_TOKENS);
    let text = complete(&base_for(p), p.name, model, &key, system, user, limit)?;
    Ok(Sent { ok: true, text, provider: p.name.into(), label: p.label.into() })
}
/// What the page's `ai.send` calls: the key is added here and the request goes only to the configured provider's fixed address.
pub fn send(cfg: Option<&Config>, store: &dyn KeyStore, system: &str, user: &str, max_tokens: Option<u32>) -> Result<Sent, String> {
    send_to(&|p| p.base.to_string(), cfg, store, system, user, max_tokens)
}
/// One tiny call to prove the key works. Sends no map data.
pub fn test(cfg: Option<&Config>, store: &dyn KeyStore) -> Result<String, String> {
    send(cfg, store, "Reply with the single word OK.", "Say OK.", Some(16)).map(|s| s.label)
}

/// First launch: an old `.ai.json` in the Data folder is moved into the keychain, then deleted. Returns true if it was imported.
pub fn import_legacy_config(folder: &Path, store: &dyn KeyStore, config_path: &Path) -> Result<bool, String> {
    let file = folder.join(".ai.json");
    let Ok(bytes) = std::fs::read(&file) else { return Ok(false) };
    let Ok(v) = serde_json::from_slice::<serde_json::Value>(&bytes) else { return Ok(false) };
    let (Some(name), Some(key)) = (v["provider"].as_str(), v["apiKey"].as_str().map(str::trim).filter(|k| !k.is_empty())) else { return Ok(false) };
    if provider(name).is_none() { return Ok(false); }
    store.set(key)?;
    write_config(config_path, &Config { provider: name.into(), model: v["model"].as_str().map(str::trim).filter(|m| !m.is_empty()).map(String::from) })?;
    std::fs::remove_file(&file).map_err(|_| "The key is in the keychain, but the old file could not be deleted. Delete it yourself.".to_string())?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};
    use tempfile::tempdir;

    #[test]
    fn the_key_store_is_named_per_os() {
        assert_eq!(key_store_label_for("macos"), "macOS Keychain");
        assert_eq!(key_store_label_for("windows"), "Windows Credential Manager");
        assert_eq!(key_store_label_for("linux"), "system keychain");
    }

    const KEY: &str = "sk-secret-123456";
    #[derive(Default)] struct Mem(RefCell<Option<String>>);
    impl KeyStore for Mem {
        fn get(&self) -> Option<String> { self.0.borrow().clone() }
        fn set(&self, k: &str) -> Result<(), String> { *self.0.borrow_mut() = Some(k.into()); Ok(()) }
        fn delete(&self) -> Result<(), String> { *self.0.borrow_mut() = None; Ok(()) }
    }
    fn cfg(p: &str) -> Config { Config { provider: p.into(), model: None } }

    /// A fake provider on localhost: records the raw request, answers `reply` with `code`.
    fn fake(reply: &str, code: u16) -> (String, Arc<Mutex<Vec<String>>>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let (url, seen, reply) = (format!("http://{}", l.local_addr().unwrap()), Arc::new(Mutex::new(vec![])), reply.to_string());
        let s2 = seen.clone();
        std::thread::spawn(move || {
            for mut c in l.incoming().flatten() {
                let mut buf = vec![0u8; 65536];
                let mut n = 0;
                loop {
                    let r = c.read(&mut buf[n..]).unwrap_or(0); n += r;
                    let head = String::from_utf8_lossy(&buf[..n]).to_string();
                    if let Some(i) = head.find("\r\n\r\n") {
                        let len = head.lines().find_map(|l| l.to_lowercase().strip_prefix("content-length: ").and_then(|v| v.trim().parse::<usize>().ok())).unwrap_or(0);
                        if n >= i + 4 + len { break; }
                    }
                    if r == 0 { break; }
                }
                s2.lock().unwrap().push(String::from_utf8_lossy(&buf[..n]).to_string());
                let body = if head_path(&s2) == "/v1/messages" { format!(r#"{{"content":[{{"type":"text","text":{}}}]}}"#, serde_json::to_string(&reply).unwrap()) } else { format!(r#"{{"choices":[{{"message":{{"content":{}}}}}]}}"#, serde_json::to_string(&reply).unwrap()) };
                let _ = write!(c, "HTTP/1.1 {code} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            }
        });
        (url, seen)
    }
    fn head_path(seen: &Arc<Mutex<Vec<String>>>) -> String { seen.lock().unwrap().last().and_then(|r| r.split_whitespace().nth(1).map(String::from)).unwrap_or_default() }

    #[test]
    fn only_the_two_known_providers_exist() {
        assert!(provider("claude").is_some() && provider("deepseek").is_some());
        assert!(provider("openai").is_none() && provider("https://evil.example").is_none() && provider("").is_none());
        assert!(PROVIDERS.iter().all(|p| p.base.starts_with("https://api.")));
    }

    #[test]
    fn a_provider_outside_the_list_is_off_and_never_called() {
        let store = Mem::default(); store.set(KEY).unwrap();
        let st = status(Some(&cfg("evil")), &store); assert!(!st.on);
        assert!(send(Some(&cfg("evil")), &store, "s", "u", None).is_err());
        assert!(!status(None, &store).on);
    }

    #[test]
    fn status_says_on_off_and_the_provider_and_nothing_secret() {
        let store = Mem::default();
        let off = status(Some(&cfg("claude")), &store); assert!(!off.on && off.problem.unwrap().contains("API key"));
        store.set(KEY).unwrap();
        let on = serde_json::to_string(&status(Some(&Config { provider: "deepseek".into(), model: Some("secret-model".into()) }), &store)).unwrap();
        assert!(on.contains("\"on\":true") && on.contains("DeepSeek") && !on.contains(KEY) && !on.contains("secret-model"));
    }

    #[test]
    fn send_adds_the_key_for_claude_and_deepseek_and_returns_only_the_answer() {
        for (name, header) in [("claude", "x-api-key: sk-secret-123456"), ("deepseek", "authorization: bearer sk-secret-123456")] {
            let (url, seen) = fake("RAW", 200); let store = Mem::default(); store.set(KEY).unwrap();
            let out = send_to(&|_| url.clone(), Some(&cfg(name)), &store, "SYS", "USER TEXT", Some(100)).unwrap();
            assert_eq!(out.text, "RAW"); assert!(!serde_json::to_string(&out).unwrap().contains(KEY));
            let req = seen.lock().unwrap()[0].to_lowercase(); assert!(req.contains(header), "{name}: {req}");
            assert!(req.contains("user text") && req.contains("\"max_tokens\":100"));
        }
    }

    #[test]
    fn max_tokens_is_capped() {
        let (url, seen) = fake("x", 200); let store = Mem::default(); store.set(KEY).unwrap();
        send_to(&|_| url.clone(), Some(&cfg("claude")), &store, "S", "U", Some(1_000_000)).unwrap();
        assert!(seen.lock().unwrap()[0].contains(&format!("\"max_tokens\":{MAX_OUT_TOKENS}")));
    }

    #[test]
    fn errors_never_contain_the_key() {
        let store = Mem::default(); store.set(KEY).unwrap();
        for code in [401u16, 403, 429, 500] {
            let (url, _) = fake(&format!("error mentioning {KEY}"), code);
            let e = send_to(&|_| url.clone(), Some(&cfg("claude")), &store, "S", "U", None).unwrap_err();
            assert!(!e.contains(KEY) && e.contains("HTTP"), "{e}");
        }
        let e = send_to(&|_| format!("http://127.0.0.1:1/{KEY}"), Some(&cfg("claude")), &store, "S", "U", None).unwrap_err();
        assert!(!e.contains(KEY), "{e}");
        assert!(send(Some(&cfg("claude")), &store, "", "U", None).unwrap_err().contains("not understood"));
        assert!(send(Some(&cfg("claude")), &store, "S", &"u".repeat(MAX_USER_CHARS + 1), None).is_err());
    }

    #[test]
    fn a_legacy_config_file_moves_into_the_keychain_and_is_deleted() {
        let (folder, cfgdir) = (tempdir().unwrap(), tempdir().unwrap()); let store = Mem::default(); let path = cfgdir.path().join("ai.json");
        std::fs::write(folder.path().join(".ai.json"), format!(r#"{{"provider":"deepseek","apiKey":"{KEY}","model":"m1"}}"#)).unwrap();
        assert!(import_legacy_config(folder.path(), &store, &path).unwrap());
        assert_eq!(store.get().as_deref(), Some(KEY)); assert!(!folder.path().join(".ai.json").exists());
        assert_eq!(read_config(&path), Some(Config { provider: "deepseek".into(), model: Some("m1".into()) }));
        assert!(!std::fs::read_to_string(&path).unwrap().contains(KEY), "the key is not written next to the settings");
        assert!(!import_legacy_config(folder.path(), &store, &path).unwrap(), "nothing left to import");
    }

    #[test]
    fn a_bad_legacy_file_is_left_alone() {
        let (folder, cfgdir) = (tempdir().unwrap(), tempdir().unwrap()); let store = Mem::default();
        std::fs::write(folder.path().join(".ai.json"), r#"{"provider":"openai","apiKey":"k"}"#).unwrap();
        assert!(!import_legacy_config(folder.path(), &store, &cfgdir.path().join("ai.json")).unwrap());
        assert!(folder.path().join(".ai.json").exists() && store.get().is_none());
    }
}
