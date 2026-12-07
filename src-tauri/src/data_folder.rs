//! The Data folder (ADR 0006): the Rust core only moves bytes in and out of it. The database itself runs in the webview (sqlite-wasm).
//! The folder holds `sheets-map.db` and `backups/<name>`. Every path the page sends is relative to the chosen folder and is checked here:
//! only those two shapes are allowed, so `..`, absolute paths, separators and any other file are refused.
//! Writes go to `<path>.tmp`, are synced, then renamed over the target. `std::fs::rename` replaces an existing file on Windows 10+ too
//! (it uses MoveFileEx with REPLACE_EXISTING), so the same code is atomic on macOS and Windows.
use serde::Serialize;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub const DB: &str = "sheets-map.db";
pub const BACKUPS: &str = "backups";
const MAX_LEGACY_BYTES: u64 = 5_000_000;

/// A plain file name: letters, digits, `_`, `-`, `.`; never starts with a dot, never contains `..`.
pub fn valid_name(name: &str) -> bool {
    let mut chars = name.chars();
    matches!(chars.next(), Some(c) if c.is_ascii_alphanumeric() || c == '_' || c == '-')
        && name.len() <= 100
        && !name.contains("..")
        && !name.ends_with('.') // Windows drops a trailing dot, so two names would be one file
        && !reserved_on_windows(name)
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
}

/// Windows device names (`CON`, `NUL`, `COM1`…) cannot be files there, with or without an extension.
fn reserved_on_windows(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").to_ascii_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4 && (stem.starts_with("COM") || stem.starts_with("LPT")) && matches!(stem.as_bytes()[3], b'1'..=b'9'))
}

/// `sheets-map.db` or `backups/<plain name>`, resolved against the Data folder. Anything else is an error.
pub fn resolve(root: &Path, rel: &str) -> Result<PathBuf, String> {
    if rel == DB { return Ok(root.join(DB)); }
    match rel.strip_prefix("backups/") {
        Some(name) if valid_name(name) => Ok(root.join(BACKUPS).join(name)),
        _ => Err(format!("\"{rel}\" is not a path in the Data folder.")),
    }
}

fn not_found(e: &std::io::Error) -> bool { e.kind() == std::io::ErrorKind::NotFound }

/// The file's bytes, or None when it does not exist.
pub fn read(root: &Path, rel: &str) -> Result<Option<Vec<u8>>, String> {
    match fs::read(resolve(root, rel)?) {
        Ok(b) => Ok(Some(b)),
        Err(e) if not_found(&e) => Ok(None),
        Err(e) => Err(format!("Could not read {rel}: {e}")),
    }
}

/// Write `bytes` so that a crash leaves either the old file or the new one, never half of it. Creates `backups/` when needed.
pub fn write(root: &Path, rel: &str, bytes: &[u8]) -> Result<(), String> {
    let path = resolve(root, rel)?;
    if let Some(dir) = path.parent() { fs::create_dir_all(dir).map_err(|e| format!("Could not make the folder: {e}"))?; }
    let tmp = PathBuf::from(format!("{}.tmp", path.display()));
    let result = (|| -> std::io::Result<()> {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        fs::rename(&tmp, &path)
    })();
    if let Err(e) = result { let _ = fs::remove_file(&tmp); return Err(format!("Could not write {rel}: {e}")); }
    Ok(())
}

/// Bare file names in `backups` (the only folder that can be listed), sorted. A missing folder is empty. Leftover `.tmp` files are not listed.
pub fn list(root: &Path, dir: &str) -> Result<Vec<String>, String> {
    if dir != BACKUPS { return Err(format!("\"{dir}\" is not a folder in the Data folder.")); }
    let rd = match fs::read_dir(root.join(BACKUPS)) {
        Ok(rd) => rd,
        Err(e) if not_found(&e) => return Ok(vec![]),
        Err(e) => return Err(format!("Could not read the backups folder: {e}")),
    };
    let mut names: Vec<String> = rd.filter_map(|e| e.ok()).filter(|e| e.path().is_file())
        .filter_map(|e| e.file_name().into_string().ok()).filter(|n| valid_name(n) && !n.ends_with(".tmp")).collect();
    names.sort();
    Ok(names)
}

/// Deleting a file that is not there is not an error.
pub fn remove(root: &Path, rel: &str) -> Result<(), String> {
    match fs::remove_file(resolve(root, rel)?) {
        Ok(()) => Ok(()),
        Err(e) if not_found(&e) => Ok(()),
        Err(e) => Err(format!("Could not remove {rel}: {e}")),
    }
}

/// Modified time in milliseconds since 1970, with the sub-millisecond part as a fraction (so two writes in one millisecond differ), or None.
pub fn modified(root: &Path, rel: &str) -> Result<Option<f64>, String> {
    match fs::metadata(resolve(root, rel)?) {
        Ok(m) => {
            let d = m.modified().map_err(|e| e.to_string())?.duration_since(UNIX_EPOCH).unwrap_or_default();
            Ok(Some(d.as_micros() as f64 / 1000.0))
        }
        Err(e) if not_found(&e) => Ok(None),
        Err(e) => Err(format!("Could not read {rel}: {e}")),
    }
}

#[derive(Debug, Serialize, PartialEq)]
pub struct Legacy { pub name: String, pub text: Option<String> }

/// Old Data files (`<name>.json`) in the top of the folder, read-only, for Import existing maps. Dot-files, folders and odd names are skipped;
/// a file that is too large or not UTF-8 comes back with text null so the import reports it. Nothing is created or changed.
pub fn legacy_maps(root: &Path) -> Result<Vec<Legacy>, String> {
    let mut out: Vec<Legacy> = fs::read_dir(root).map_err(|e| format!("Cannot read the Data folder: {e}"))?
        .filter_map(|e| e.ok()).filter(|e| e.path().is_file())
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?.strip_suffix(".json")?.to_string();
            if !valid_name(&name) { return None; }
            let small = e.metadata().map_or(false, |m| m.len() <= MAX_LEGACY_BYTES);
            Some(Legacy { text: if small { fs::read_to_string(e.path()).ok() } else { None }, name })
        }).collect();
    out.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn missing_files_give_none_and_a_missing_backups_folder_lists_empty() {
        let d = tempdir().unwrap();
        assert_eq!(read(d.path(), DB).unwrap(), None);
        assert_eq!(read(d.path(), "backups/x.db").unwrap(), None);
        assert_eq!(modified(d.path(), DB).unwrap(), None);
        assert_eq!(modified(d.path(), "backups/x.db").unwrap(), None);
        assert!(list(d.path(), BACKUPS).unwrap().is_empty());
        remove(d.path(), DB).unwrap(); // not an error
    }

    #[test]
    fn write_read_list_remove_round_trip() {
        let d = tempdir().unwrap();
        write(d.path(), DB, b"one").unwrap();
        write(d.path(), "backups/20261207T101500000000000Z.db", b"old").unwrap();
        write(d.path(), "backups/pre-import-20261207T101600000000000Z.db", b"older").unwrap();
        assert_eq!(read(d.path(), DB).unwrap().unwrap(), b"one");
        assert_eq!(read(d.path(), "backups/20261207T101500000000000Z.db").unwrap().unwrap(), b"old");
        assert_eq!(list(d.path(), BACKUPS).unwrap(), vec!["20261207T101500000000000Z.db", "pre-import-20261207T101600000000000Z.db"]);
        remove(d.path(), "backups/20261207T101500000000000Z.db").unwrap();
        assert_eq!(list(d.path(), BACKUPS).unwrap(), vec!["pre-import-20261207T101600000000000Z.db"]);
        assert!(modified(d.path(), DB).unwrap().unwrap() > 1.0e12);
        write(d.path(), DB, b"").unwrap();
        assert_eq!(read(d.path(), DB).unwrap().unwrap(), b""); // an empty file is a file, not a missing one
    }

    #[test]
    fn paths_outside_the_data_folder_are_refused_by_every_command() {
        let d = tempdir().unwrap();
        let bad = ["../x", "/etc/passwd", "backups/../../x", "backups/../x.db", "other.db", "", "backups", "backups/", "backups/a/b.db",
                   "backups\\x.db", "backups/.hidden", "./sheets-map.db", "sheets-map.db/", "C:\\x.db", "sheets-map.db.tmp", "backups//x.db", "..", "backups/..",
                   // Windows shapes: backslashes, drive letters, UNC paths, device names, alternate streams, trailing dots
                   "backups\\..\\..\\x", "backups/..\\..\\x", "C:\\x", "C:x", "c:/x", "\\\\server\\x", "//server/x", "\\\\?\\C:\\x",
                   "\\sheets-map.db", "/sheets-map.db", "backups/C:x.db", "backups/x.db:stream", "backups/CON", "backups/nul.db", "backups/Com1.db",
                   "backups/lpt9", "backups/x.", "sheets-map.db\\", "sheets-map.db "];
        for p in bad {
            assert!(resolve(d.path(), p).is_err(), "{p}");
            assert!(read(d.path(), p).is_err(), "{p}");
            assert!(write(d.path(), p, b"x").is_err(), "{p}");
            assert!(remove(d.path(), p).is_err(), "{p}");
            assert!(modified(d.path(), p).is_err(), "{p}");
        }
        for dir in ["", ".", "..", "/", "backups/x", "other", "../backups"] { assert!(list(d.path(), dir).is_err(), "{dir:?}"); }
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 0, "nothing was created");
        assert!(!d.path().parent().unwrap().join("x").exists());
    }

    #[test]
    fn a_write_replaces_an_existing_file_atomically_and_leaves_no_temp_file() {
        let d = tempdir().unwrap();
        write(d.path(), DB, b"old").unwrap();
        fs::write(d.path().join("sheets-map.db.tmp"), "half a file").unwrap(); // a crashed earlier write
        write(d.path(), DB, b"new").unwrap();
        assert_eq!(read(d.path(), DB).unwrap().unwrap(), b"new");
        assert!(!d.path().join("sheets-map.db.tmp").exists());
        // the rename cannot happen (the target is a folder): the error is reported, the temp file is cleaned up and nothing else changes
        fs::create_dir_all(d.path().join("backups").join("blocked.db")).unwrap();
        assert!(write(d.path(), "backups/blocked.db", b"x").is_err());
        assert!(d.path().join("backups").join("blocked.db").is_dir() && !d.path().join("backups").join("blocked.db.tmp").exists());
    }

    #[test]
    fn windows_device_names_are_refused_but_look_alikes_are_fine() {
        for n in ["CON", "con.db", "Prn", "AUX.txt", "NUL", "COM1", "lpt9.db", "x."] { assert!(!valid_name(n), "{n}"); }
        for n in ["console.db", "com10.db", "com0", "lpt", "conx", "a.b.db", "pre-import-1.db"] { assert!(valid_name(n), "{n}"); }
    }

    #[test]
    fn modified_changes_after_a_write() {
        let d = tempdir().unwrap();
        write(d.path(), DB, b"a").unwrap();
        let first = modified(d.path(), DB).unwrap().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(15));
        write(d.path(), DB, b"b").unwrap();
        assert_ne!(modified(d.path(), DB).unwrap().unwrap(), first);
    }

    #[test]
    fn list_skips_temp_files_folders_and_odd_names() {
        let d = tempdir().unwrap();
        write(d.path(), "backups/a.db", b"1").unwrap();
        fs::write(d.path().join("backups").join("b.db.tmp"), "x").unwrap();
        fs::write(d.path().join("backups").join(".hidden"), "x").unwrap();
        fs::create_dir(d.path().join("backups").join("sub")).unwrap();
        assert_eq!(list(d.path(), BACKUPS).unwrap(), vec!["a.db"]);
    }

    #[test]
    fn legacy_maps_are_listed_and_read_without_changing_anything() {
        let d = tempdir().unwrap();
        fs::write(d.path().join("work.json"), r#"{"a":1}"#).unwrap();
        fs::write(d.path().join("bad.json"), [0xff, 0xfe, 0x00]).unwrap();
        fs::write(d.path().join(".ai.json"), "{}").unwrap();
        fs::write(d.path().join("notes.txt"), "x").unwrap();
        fs::write(d.path().join("work.json.bak"), "x").unwrap();
        fs::create_dir(d.path().join(".history")).unwrap();
        fs::create_dir(d.path().join("dir.json")).unwrap();
        let got = legacy_maps(d.path()).unwrap();
        assert_eq!(got, vec![Legacy { name: "bad".into(), text: None }, Legacy { name: "work".into(), text: Some(r#"{"a":1}"#.into()) }]);
        assert_eq!(fs::read_dir(d.path()).unwrap().count(), 7);
    }
}
