# 05: Web build on sqlite-wasm and a Data folder

**What to build:** The web Platform on the Data folder: `@sqlite.org/sqlite-wasm` as a driver (in a Web Worker), a File System Access folder implementing the folder interface, the first-run "Choose your Data folder" screen, and `npm run serve` on port 4173.

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] `app/src/lib/store/drivers/wasm.js` implements the driver interface (`sqlite3_deserialize` / `sqlite3_js_db_export`)
- [ ] `app/src/lib/store/folders/fsa.js` implements the folder interface with `showDirectoryPicker`; `write` uses `createWritable()` (written to a temp file, swapped on `close()`); `modified` from `getFile().lastModified`
- [ ] The directory handle is kept in IndexedDB; on start, `queryPermission` / `requestPermission` (one click); "Change Data folder" in the menu
- [ ] `navigator.storage.persist()` requested once
- [ ] Web Locks: the first tab takes `sheets-map-editor`; other tabs open read-only with a banner
- [ ] No `showDirectoryPicker` (Firefox, Safari): a full-page message to use Edge or Chrome
- [ ] Clash from ticket 03 shows ADR 0002's Reload / Overwrite dialog
- [ ] A "last backup" line in the map menu
- [ ] `package.json`: `serve` = build + `vite preview --port 4173 --strictPort`; Vite config sets the same for `preview`
- [ ] e2e `scripts/e2e-data-folder.mjs`: pick a temp folder (Chrome with a pre-granted handle, or an injected test folder), create a map, reload the page, map still there; two tabs → second is read-only; file changed outside → Reload / Overwrite
