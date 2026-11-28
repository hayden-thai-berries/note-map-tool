# 07: macOS app with a Map folder

**What to build:** A macOS app the user opens by double-clicking, with no Python or terminal. On first launch it asks for a Map folder (the existing data folder can be chosen as is, with its Snapshot history), remembers it, and lets the user change it later. Maps are listed, opened, created, edited and saved exactly as on the web.

**Blocked by:** 02 (Web version works with no server)

**Status:** ready-for-agent

Phase: 1 (macOS + Web). ADR 0004.

- [ ] A Tauri v2 shell loads the bundled app; no HTTP server is involved
- [ ] A native Platform implementation: list, load, save (Base hash check, Snapshot first, atomic write so a quit mid-save never corrupts the Data file), create, force overwrite, list and restore Snapshots, in the same history layout as today
- [ ] Map names are validated; anything that would resolve outside the Map folder is refused; dot-files are never listed or returned
- [ ] First launch shows a folder picker; the choice is remembered; a setting shows the current Map folder and changes it
- [ ] The app reopens the last map on launch
- [ ] Closing the window with unsaved changes warns, as the leave-page warning does today
- [ ] Rust tests run the Platform contract cases against a temporary Map folder, plus the atomic-write case
- [ ] Choosing the existing data folder shows the current maps and their Snapshots without converting anything
