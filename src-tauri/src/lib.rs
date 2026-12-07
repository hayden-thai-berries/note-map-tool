//! The desktop shell. The page reaches storage and AI only through the commands below; each one checks its input.
mod ai;
mod data_folder;

use serde::Serialize;
use std::path::PathBuf;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

fn settings_dir(app: &AppHandle) -> Result<PathBuf, String> { app.path().app_config_dir().map_err(|e| e.to_string()) }
fn settings_file(app: &AppHandle) -> Result<PathBuf, String> { Ok(settings_dir(app)?.join("settings.json")) }
fn ai_file(app: &AppHandle) -> Result<PathBuf, String> { Ok(settings_dir(app)?.join("ai.json")) }

/// The remembered Data folder, if it is still there.
fn folder(app: &AppHandle) -> Result<PathBuf, String> {
    let v: serde_json::Value = std::fs::read(settings_file(app)?).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default();
    // "mapFolder" is what earlier versions called it
    match v["dataFolder"].as_str().or(v["mapFolder"].as_str()).map(PathBuf::from) {
        Some(p) if p.is_dir() => Ok(p),
        _ => Err("NO_FOLDER".into()),
    }
}

#[tauri::command]
fn get_data_folder(app: AppHandle) -> Option<String> { folder(&app).ok().map(|p| p.to_string_lossy().into_owned()) }

/// Ask the user for the Data folder (a folder picker), remember it, and move an old AI config in the folder into the keychain.
/// Returns { folder, aiImported } or null if the picker was cancelled.
#[tauri::command]
async fn choose_data_folder(app: AppHandle) -> Result<Option<serde_json::Value>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_folder() else { return Ok(None) };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(settings_dir(&app)?).map_err(|e| e.to_string())?;
    std::fs::write(settings_file(&app)?, serde_json::json!({ "dataFolder": path }).to_string()).map_err(|e| e.to_string())?;
    let imported = ai::import_legacy_config(&path, &ai::Keychain, &ai_file(&app)?).unwrap_or(false);
    Ok(Some(serde_json::json!({ "folder": path, "aiImported": imported })))
}

/// Run at every launch: an old AI config in the Data folder is imported once, then deleted.
#[tauri::command]
fn import_legacy_ai(app: AppHandle) -> Result<bool, String> { ai::import_legacy_config(&folder(&app)?, &ai::Keychain, &ai_file(&app)?) }

/// Bytes cross the bridge raw (no JSON, no base64). The page sends the path in the `x-path` header and the bytes as the body.
/// A read answers one status byte first: 0 = no such file, 1 = the file's bytes follow.
#[tauri::command]
fn folder_read(app: AppHandle, path: String) -> Result<Response, String> {
    Ok(Response::new(match data_folder::read(&folder(&app)?, &path)? {
        Some(mut b) => { b.insert(0, 1); b }
        None => vec![0],
    }))
}
#[tauri::command]
fn folder_write(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let path = request.headers().get("x-path").and_then(|v| v.to_str().ok()).ok_or("No path was sent.")?;
    let InvokeBody::Raw(bytes) = request.body() else { return Err("The bytes were not sent raw.".into()) };
    data_folder::write(&folder(&app)?, path, bytes)
}
#[tauri::command]
fn folder_list(app: AppHandle, dir: String) -> Result<Vec<String>, String> { data_folder::list(&folder(&app)?, &dir) }
#[tauri::command]
fn folder_remove(app: AppHandle, path: String) -> Result<(), String> { data_folder::remove(&folder(&app)?, &path) }
#[tauri::command]
fn folder_modified(app: AppHandle, path: String) -> Result<Option<f64>, String> { data_folder::modified(&folder(&app)?, &path) }
/// Old `<name>.json` Data files in the Data folder, read-only, for Import existing maps.
#[tauri::command]
fn folder_legacy_maps(app: AppHandle) -> Result<Vec<data_folder::Legacy>, String> { data_folder::legacy_maps(&folder(&app)?) }

fn config(app: &AppHandle) -> Option<ai::Config> { ai::read_config(&ai_file(app).ok()?) }

#[tauri::command]
fn ai_status(app: AppHandle) -> ai::Status { ai::status(config(&app).as_ref(), &ai::Keychain) }

#[derive(Serialize)]
struct Outcome { ok: bool, #[serde(skip_serializing_if = "Option::is_none")] error: Option<String>, #[serde(skip_serializing_if = "Option::is_none")] text: Option<String>, #[serde(skip_serializing_if = "Option::is_none")] provider: Option<String>, #[serde(skip_serializing_if = "Option::is_none")] label: Option<String> }

#[tauri::command]
async fn ai_send(app: AppHandle, system: String, user: String, max_tokens: Option<u32>) -> Outcome {
    match ai::send(config(&app).as_ref(), &ai::Keychain, &system, &user, max_tokens) {
        Ok(s) => Outcome { ok: true, error: None, text: Some(s.text), provider: Some(s.provider), label: Some(s.label) },
        Err(e) => Outcome { ok: false, error: Some(e), text: None, provider: None, label: None },
    }
}

#[tauri::command]
async fn ai_test(app: AppHandle) -> Outcome {
    match ai::test(config(&app).as_ref(), &ai::Keychain) {
        Ok(label) => Outcome { ok: true, error: None, text: None, provider: None, label: Some(label) },
        Err(e) => Outcome { ok: false, error: Some(e), text: None, provider: None, label: None },
    }
}

/// Set or change the provider, key and model. An empty key keeps the key already in the keychain.
#[tauri::command]
fn ai_set_config(app: AppHandle, provider: String, key: Option<String>, model: Option<String>) -> Result<(), String> {
    if ai::provider(&provider).is_none() { return Err("Choose Claude or DeepSeek.".into()); }
    use ai::KeyStore;
    if let Some(k) = key.as_deref().map(str::trim).filter(|k| !k.is_empty()) { ai::Keychain.set(k)?; }
    ai::write_config(&ai_file(&app)?, &ai::Config { provider, model: model.map(|m| m.trim().to_string()).filter(|m| !m.is_empty()) })
}

/// Delete the key from the keychain and forget the provider.
#[tauri::command]
fn ai_remove(app: AppHandle) -> Result<(), String> {
    use ai::KeyStore;
    ai::Keychain.delete()?;
    let _ = std::fs::remove_file(ai_file(&app)?);
    Ok(())
}

/// The OS's name for where the AI key is kept ("macOS Keychain", "Windows Credential Manager").
#[tauri::command]
fn ai_key_store_label() -> &'static str { ai::key_store_label() }

/// What AI settings may show: the provider and whether a key is stored (never the key).
#[tauri::command]
fn ai_settings(app: AppHandle) -> serde_json::Value {
    use ai::KeyStore;
    let c = config(&app);
    serde_json::json!({ "provider": c.as_ref().map(|c| c.provider.clone()), "model": c.and_then(|c| c.model), "hasKey": ai::Keychain.get().is_some() })
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![get_data_folder, choose_data_folder, import_legacy_ai, folder_read, folder_write, folder_list, folder_remove, folder_modified, folder_legacy_maps, ai_status, ai_send, ai_test, ai_set_config, ai_remove, ai_settings, ai_key_store_label])
        .run(tauri::generate_context!())
        .expect("error while running the app");
}
