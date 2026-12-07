# 07: Tauri app on the Data folder

**What to build:** The native Platform on the same store, folder and `sqlite-wasm` driver as the web build (ADR 0006: one engine; `rusqlite` was set aside). The Rust core gives only file commands for the Data folder, confined to it, and keeps the AI key in the keychain. The Map folder becomes the Data folder; the JSON Map-folder storage in the Rust core is removed.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] Rust commands `folder_read(path)` → bytes or null, `folder_write(path, bytes)` (write `<path>.tmp`, then rename over the target), `folder_list(dir)` → bare names, `folder_remove(path)`, `folder_modified(path)` → ms or null; every path is relative to the chosen Data folder, and `..`, absolute paths, and anything outside `sheets-map.db` and `backups/` are refused
- [ ] `app/src/lib/store/folders/tauri.js` implements the folder interface over those commands
- [ ] `native.js` uses `dataFolder` with the `sqlite-wasm` driver and that folder; the Data folder is chosen and remembered with the existing folder chooser (`get_map_folder` / `choose_map_folder`, renamed to Data folder in the UI)
- [ ] The old `save_map` / `load_map` / `list_maps` / Snapshot file commands removed; a Map folder holding old `.json` Data files offers **Import existing maps** (ticket 06's `importMaps`)
- [ ] AI keeps using the keychain (`keyring`, already macOS + Windows); unchanged
- [ ] `cargo test`: every folder command on a temp dir, including path confinement, the atomic replace of an existing file, and `modified` changing after a write
- [ ] The app builds (`npm run app`) and a `sheets-map.db` made by the web build opens in the app and the other way round (manual check recorded here if it cannot be automated)
