//! The Map folder: Data files and Snapshots on disk, in the same layout `server.py` used, so an existing `data/` folder opens as is.
//!   <folder>/<name>.json                        the Data file
//!   <folder>/<name>.json.bak                    the version before the last save
//!   <folder>/.history/<name>.json/<name>-<UTC stamp>.json   Snapshots, newest 20 kept
//! Rules (docs/DESIGN.md): every load returns the file's hash; a save carries it back and is refused if the file changed since;
//! a Snapshot is taken before every replace; the replace is atomic (write a temp file, then rename), so a quit mid-save never leaves half a file.
//! Names that could leave the folder are refused, and dot-files are never listed or returned.
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

pub const KEEP_SNAPSHOTS: usize = 20;
pub const MAX_BYTES: usize = 1_000_000;
const LISTS: [&str; 5] = ["departments", "sheets", "links", "flows", "removed"];

#[derive(Debug, PartialEq, Serialize)]
#[serde(tag = "result", rename_all = "lowercase")]
pub enum Saved {
    Ok { hash: String },
    Conflict,
}

#[derive(Serialize)]
pub struct Loaded {
    pub text: String,
    pub hash: String,
}

pub fn hash(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// A plain file name: letters, digits, `_`, `-`, `.`; never starts with a dot, never contains `..`, no separators.
pub fn valid_name(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_alphanumeric() || c == '_' || c == '-')
        && name.len() <= 100
        && !name.contains("..")
        && name.chars().all(|c| c.is_alphanumeric() || c == '_' || c == '-' || c == '.')
}

fn check(name: &str) -> Result<(), String> {
    if valid_name(name) { Ok(()) } else { Err(format!("\"{name}\" is not a valid map name.")) }
}

fn data_path(folder: &Path, name: &str) -> PathBuf { folder.join(format!("{name}.json")) }
fn history_dir(folder: &Path, name: &str) -> PathBuf { folder.join(".history").join(format!("{name}.json")) }

/// The shape check `server.py` made before it wrote a Data file.
pub fn is_data_file(v: &serde_json::Value) -> bool {
    v.get("schemaVersion").map_or(false, |x| x.is_i64() || x.is_u64())
        && LISTS.iter().all(|k| v.get(k).map_or(false, |x| x.is_array()))
        && v.get("tickets").and_then(|t| t.get("items")).map_or(false, |x| x.is_array())
}

/// Maps that have a Data file, sorted. Dot-files, folders and anything with an odd name are not listed.
pub fn list_maps(folder: &Path) -> Result<Vec<String>, String> {
    let mut names: Vec<String> = fs::read_dir(folder)
        .map_err(|e| format!("Cannot read the Map folder: {e}"))?
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_file())
        .filter_map(|e| e.file_name().into_string().ok())
        .filter_map(|f| f.strip_suffix(".json").map(str::to_string))
        .filter(|n| valid_name(n))
        .collect();
    names.sort();
    Ok(names)
}

pub fn load_map(folder: &Path, name: &str) -> Result<Option<Loaded>, String> {
    check(name)?;
    match fs::read(data_path(folder, name)) {
        Ok(bytes) => {
            let hash = hash(&bytes);
            let text = String::from_utf8(bytes).map_err(|_| "The file is not UTF-8.".to_string())?;
            Ok(Some(Loaded { text, hash }))
        }
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Could not read {name}: {e}")),
    }
}

/// UTC `YYYYMMDDTHHMMSS` + 9 digits of nanoseconds: sorts as time, the same shape `server.py` used.
fn stamp() -> String {
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap_or_default();
    let (secs, nanos) = (now.as_secs() as i64, now.subsec_nanos());
    let (days, rem) = (secs.div_euclid(86_400), secs.rem_euclid(86_400));
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}{m:02}{d:02}T{:02}{:02}{:02}{nanos:09}", rem / 3600, rem % 3600 / 60, rem % 60)
}

fn snapshot(folder: &Path, name: &str, current: &Path) -> Result<(), String> {
    let dir = history_dir(folder, name);
    fs::create_dir_all(&dir).map_err(|e| format!("Could not make the history folder: {e}"))?;
    let (base, mut n) = (stamp(), 0);
    let mut dest = dir.join(format!("{name}-{base}.json"));
    while dest.exists() { n += 1; dest = dir.join(format!("{name}-{base}-{n:02}.json")); }
    fs::copy(current, &dest).map_err(|e| format!("Could not take a Snapshot: {e}"))?;
    let mut all = snapshot_ids(folder, name)?;
    all.sort();
    let extra = all.len().saturating_sub(KEEP_SNAPSHOTS);
    for old in all.into_iter().take(extra) { let _ = fs::remove_file(dir.join(old)); }
    Ok(())
}

/// Write `bytes` to `path` so that a crash leaves either the old file or the new one, never half of it.
fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let tmp = path.with_file_name(format!(".{}.tmp", path.file_name().and_then(|n| n.to_str()).unwrap_or("map")));
    let result = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        fs::rename(&tmp, path)
    })();
    if let Err(e) = result { let _ = fs::remove_file(&tmp); return Err(format!("Could not write the file: {e}")); }
    Ok(())
}

/// `base` None creates the file (Conflict if the name is taken). Otherwise the save is refused (Conflict) when the file on disk is no longer the
/// version the page loaded, unless `force`. A Snapshot of what is replaced is taken first.
pub fn save_map(folder: &Path, name: &str, text: &str, base: Option<&str>, force: bool) -> Result<Saved, String> {
    check(name)?;
    if text.is_empty() || text.len() > MAX_BYTES { return Err("The file is empty or too large.".into()); }
    let parsed: serde_json::Value = serde_json::from_str(text).map_err(|_| "That is not JSON.".to_string())?;
    if !is_data_file(&parsed) { return Err("That is not a map data file.".into()); }
    let path = data_path(folder, name);
    let exists = path.is_file();
    match base {
        None if exists => return Ok(Saved::Conflict),
        Some(b) if exists && !force && b != hash(&fs::read(&path).map_err(|e| e.to_string())?) => return Ok(Saved::Conflict),
        _ => {}
    }
    if exists {
        snapshot(folder, name, &path)?;
        let _ = fs::copy(&path, folder.join(format!("{name}.json.bak")));
    }
    write_atomic(&path, text.as_bytes())?;
    Ok(Saved::Ok { hash: hash(text.as_bytes()) })
}

fn snapshot_ids(folder: &Path, name: &str) -> Result<Vec<String>, String> {
    match fs::read_dir(history_dir(folder, name)) {
        Ok(rd) => Ok(rd.filter_map(|e| e.ok()).filter_map(|e| e.file_name().into_string().ok()).filter(|f| f.ends_with(".json") && !f.starts_with('.')).collect()),
        Err(_) => Ok(vec![]),
    }
}

/// Snapshot ids of a map, newest first.
pub fn list_snapshots(folder: &Path, name: &str) -> Result<Vec<String>, String> {
    check(name)?;
    let mut ids = snapshot_ids(folder, name)?;
    ids.sort();
    ids.reverse();
    Ok(ids)
}

pub fn read_snapshot(folder: &Path, name: &str, id: &str) -> Result<Option<String>, String> {
    check(name)?;
    if !valid_name(id) || !id.ends_with(".json") { return Err("That is not a Snapshot.".into()); }
    match fs::read_to_string(history_dir(folder, name).join(id)) {
        Ok(t) => Ok(Some(t)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn doc(title: &str) -> String {
        format!(r#"{{"schemaVersion":1,"title":"{title}","departments":[],"sheets":[],"links":[],"flows":[],"removed":[],"tickets":{{"nextId":1,"items":[]}}}}"#)
    }
    fn hash_of(r: Saved) -> String { match r { Saved::Ok { hash } => hash, Saved::Conflict => panic!("unexpected conflict") } }

    #[test]
    fn create_load_and_list_round_trip() {
        let d = tempdir().unwrap();
        let h = hash_of(save_map(d.path(), "a", &doc("A"), None, false).unwrap());
        let got = load_map(d.path(), "a").unwrap().unwrap();
        assert_eq!((got.hash.as_str(), got.text.as_str()), (h.as_str(), doc("A").as_str()));
        assert_eq!(list_maps(d.path()).unwrap(), vec!["a"]);
        assert!(load_map(d.path(), "nothing").unwrap().is_none());
    }

    #[test]
    fn create_never_overwrites_and_a_stale_hash_is_refused_with_nothing_written() {
        let d = tempdir().unwrap();
        let h1 = hash_of(save_map(d.path(), "a", &doc("A"), None, false).unwrap());
        assert_eq!(save_map(d.path(), "a", &doc("B"), None, false).unwrap(), Saved::Conflict);
        let h2 = hash_of(save_map(d.path(), "a", &doc("B"), Some(&h1), false).unwrap());
        assert_eq!(save_map(d.path(), "a", &doc("C"), Some(&h1), false).unwrap(), Saved::Conflict);
        assert_eq!(load_map(d.path(), "a").unwrap().unwrap().text, doc("B"));
        assert!(matches!(save_map(d.path(), "a", &doc("C"), Some(&h1), true).unwrap(), Saved::Ok { .. }));
        assert_ne!(h1, h2);
    }

    #[test]
    fn a_snapshot_per_save_the_newest_twenty_kept_and_listed_newest_first() {
        let d = tempdir().unwrap();
        let mut h = hash_of(save_map(d.path(), "a", &doc("v0"), None, false).unwrap());
        assert!(list_snapshots(d.path(), "a").unwrap().is_empty());
        for i in 1..=25 { h = hash_of(save_map(d.path(), "a", &doc(&format!("v{i}")), Some(&h), false).unwrap()); }
        let ids = list_snapshots(d.path(), "a").unwrap();
        assert_eq!(ids.len(), KEEP_SNAPSHOTS);
        assert!(ids.windows(2).all(|w| w[0] > w[1]));
        assert_eq!(read_snapshot(d.path(), "a", &ids[0]).unwrap().unwrap(), doc("v24"));
        assert!(read_snapshot(d.path(), "a", "nope.json").unwrap().is_none());
    }

    #[test]
    fn names_that_leave_the_folder_are_refused_and_dot_files_are_never_listed() {
        let d = tempdir().unwrap();
        for bad in ["../x", "a/b", ".hidden", "..", "a\\b", "", "a..b"] {
            assert!(load_map(d.path(), bad).is_err(), "{bad}");
            assert!(save_map(d.path(), bad, &doc("x"), None, false).is_err(), "{bad}");
            assert!(list_snapshots(d.path(), bad).is_err(), "{bad}");
        }
        assert!(read_snapshot(d.path(), "a", "../a.json").is_err());
        fs::write(d.path().join(".ai.json"), "{}").unwrap();
        fs::write(d.path().join(".hidden.json"), "{}").unwrap();
        fs::create_dir(d.path().join(".history")).unwrap();
        save_map(d.path(), "ok", &doc("x"), None, false).unwrap();
        save_map(d.path(), "ok", &doc("y"), Some(&hash(doc("x").as_bytes())), false).unwrap();
        assert_eq!(list_maps(d.path()).unwrap(), vec!["ok"]);
    }

    #[test]
    fn a_file_that_is_not_a_map_data_file_is_refused() {
        let d = tempdir().unwrap();
        assert!(save_map(d.path(), "a", "not json", None, false).is_err());
        assert!(save_map(d.path(), "a", r#"{"schemaVersion":1}"#, None, false).is_err());
        assert!(list_maps(d.path()).unwrap().is_empty());
    }

    #[test]
    fn a_save_is_atomic_no_temp_file_is_left_and_a_failed_replace_keeps_the_old_file() {
        let d = tempdir().unwrap();
        let h = hash_of(save_map(d.path(), "a", &doc("old"), None, false).unwrap());
        fs::write(d.path().join(".a.json.tmp"), "half a file").unwrap(); // a crashed earlier save
        save_map(d.path(), "a", &doc("new"), Some(&h), false).unwrap();
        assert_eq!(load_map(d.path(), "a").unwrap().unwrap().text, doc("new"));
        assert!(!d.path().join(".a.json.tmp").exists());
        // the rename cannot happen: the target path is a folder. The error is reported and nothing else is touched.
        fs::create_dir(d.path().join("blocked.json")).unwrap();
        assert!(write_atomic(&d.path().join("blocked.json"), b"x").is_err());
        assert!(d.path().join("blocked.json").is_dir() && !d.path().join(".blocked.json.tmp").exists());
    }

    #[test]
    fn an_existing_server_py_data_folder_opens_unchanged() {
        let d = tempdir().unwrap();
        let hist = d.path().join(".history").join("work.json");
        fs::create_dir_all(&hist).unwrap();
        fs::write(d.path().join("work.json"), doc("W")).unwrap();
        fs::write(hist.join("work-20261112T101500123456789.json"), doc("old")).unwrap();
        fs::write(d.path().join("work.json.bak"), doc("bak")).unwrap();
        assert_eq!(list_maps(d.path()).unwrap(), vec!["work"]);
        assert_eq!(list_snapshots(d.path(), "work").unwrap(), vec!["work-20261112T101500123456789.json"]);
    }

    #[test]
    fn the_stamp_looks_like_a_utc_time() {
        let s = stamp();
        assert_eq!(s.len(), 8 + 1 + 6 + 9);
        assert!(s.starts_with("20") && s.as_bytes()[8] == b'T');
    }
}
