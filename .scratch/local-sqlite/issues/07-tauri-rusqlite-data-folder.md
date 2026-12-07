# 07: Tauri app on rusqlite and the Data folder

**What to build:** The native Platform on the same store and folder modules: a driver backed by `rusqlite` and a folder backed by Rust file I/O. The Map folder becomes the Data folder; the JSON Map-folder storage in the Rust core is removed.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] `rusqlite` with the `bundled` feature; commands `db_open(bytes?)`, `db_exec`, `db_all`, `db_run`, `db_bytes`, `db_close`; values cross as JSON (text, number, null)
- [ ] Folder commands `folder_read`, `folder_write` (write to `*.tmp`, then rename), `folder_list`, `folder_remove`, `folder_modified`, all confined to the chosen Data folder (refuse `..` and absolute paths)
- [ ] `native.js` uses `dataFolder` with these; the old `save_map` / `load_map` / `list_maps` file commands removed
- [ ] `cargo test`: driver commands on an in-memory database; folder commands on a temp dir, including the path confinement
- [ ] The app opens a `sheets-map.db` made by the web build and the other way round (e2e or a manual check recorded in the ticket)
- [ ] AI keeps using the keychain (`keyring`, already macOS + Windows)
