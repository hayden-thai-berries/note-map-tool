# 07: Tauri app on the Data folder

**What to build:** The native Platform on the same store, folder and `sqlite-wasm` driver as the web build (ADR 0006: one engine; `rusqlite` was set aside). The Rust core gives only file commands for the Data folder, confined to it, and keeps the AI key in the keychain. The Map folder becomes the Data folder; the JSON Map-folder storage in the Rust core is removed.

**Blocked by:** 03

**Status:** in-progress (manual checks left, see the end)

- [x] Rust commands `folder_read(path)` → bytes or null, `folder_write(path, bytes)` (write `<path>.tmp`, then rename over the target), `folder_list(dir)` → bare names, `folder_remove(path)`, `folder_modified(path)` → ms or null; every path is relative to the chosen Data folder, and `..`, absolute paths, and anything outside `sheets-map.db` and `backups/` are refused
- [x] `app/src/lib/store/folders/tauri.js` implements the folder interface over those commands
- [x] `native.js` uses `dataFolder` with the `sqlite-wasm` driver and that folder; the Data folder is chosen and remembered with the existing folder chooser (`get_map_folder` / `choose_map_folder`, renamed to Data folder in the UI)
- [x] The old `save_map` / `load_map` / `list_maps` / Snapshot file commands removed; a Map folder holding old `.json` Data files offers **Import existing maps** (ticket 06's `importMaps`)
- [x] AI keeps using the keychain (`keyring`, already macOS + Windows); unchanged
- [x] `cargo test`: every folder command on a temp dir, including path confinement, the atomic replace of an existing file, and `modified` changing after a write
- [ ] The app builds (`npm run app`) and a `sheets-map.db` made by the web build opens in the app and the other way round (manual check recorded here if it cannot be automated)

## Built

- Bytes cross raw (no JSON, no base64): `folder_write` takes the body as raw bytes with the path in the `x-path` header; `folder_read` answers an ArrayBuffer whose first byte is 0 (no file) or 1 (bytes follow). `folder_modified` is ms with a fraction (microsecond precision).
- `src-tauri/src/data_folder.rs` replaces `store.rs`; `folder_legacy_maps` is the read-only command behind Import existing maps; `get_map_folder`/`choose_map_folder` are now `get_data_folder`/`choose_data_folder` (an old `mapFolder` setting is still read).
- Shared code: `app/src/lib/platform/data-api.js` (used by `web.js` and `native.js`). No Web Locks in the app (one window). Closing the window calls `flush()` first, then the existing warning.
- Rename on Windows: `std::fs::rename` replaces an existing file on Windows 10+.

## Left (cannot be done without clicking native dialogs)

- [ ] The built app: pick a Data folder, make a map, quit, relaunch; open a `sheets-map.db` made by the web build in the app, and the other way round.
- [ ] Import existing maps from `.json` files in a chosen Data folder.
