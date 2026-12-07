# 05: Web build on sqlite-wasm and a Data folder

**What to build:** The web Platform on the Data folder: `@sqlite.org/sqlite-wasm` as a driver (on the main thread, see Notes), a File System Access folder implementing the folder interface, the first-run "Choose your Data folder" screen, and `npm run serve` on port 4173.

**Blocked by:** 03

**Status:** done

- [x] `app/src/lib/store/drivers/wasm.js` implements the driver interface (`sqlite3_deserialize` / `sqlite3_js_db_export`)
- [x] `app/src/lib/store/folders/fsa.js` implements the folder interface with `showDirectoryPicker`; `write` uses `createWritable()` (written to a temp file, swapped on `close()`); `modified` from `getFile().lastModified`
- [x] The directory handle is kept in IndexedDB; on start, `queryPermission` / `requestPermission` (one click); "Change Data folder" in the menu
- [x] `navigator.storage.persist()` requested once
- [x] Web Locks: the first tab takes `sheets-map-editor`; other tabs open read-only with a banner
- [x] No `showDirectoryPicker` (Firefox, Safari): a full-page message to use Edge or Chrome
- [x] Clash from ticket 03 shows ADR 0002's Reload / Overwrite dialog
- [x] A "last backup" line in the map menu
- [x] `package.json`: `serve` = build + `vite preview --port 4173 --strictPort`; Vite config sets the same for `preview`
- [x] e2e `scripts/e2e-data-folder.mjs`: pick a temp folder (Chrome with a pre-granted handle, or an injected test folder), create a map, reload the page, map still there; two tabs → second is read-only; file changed outside → Reload / Overwrite

## Notes

- **Deviation: no Web Worker.** The database is held in memory, so no OPFS VFS is needed and the driver interface is synchronous. `drivers/wasm.js` runs sqlite-wasm on the main thread (`sqlite3_deserialize` / `sqlite3_js_db_export`).
- `@sqlite.org/sqlite-wasm` is pinned at 3.54.1-build1; Vite excludes it from `optimizeDeps`.
- The web Platform is `app/src/lib/platform/web.js` (name `web`). Test hook: `window.__sheetsMapTestDirectory = true` uses the OPFS root as the Data folder; the e2e harness options `testDirectory` and `noPicker` set it.
- A clash after a save is returned as `{ conflict: true }`, so the existing Reload / Overwrite UI (toolbar and modals) is reused. Reload calls `reload()` on the next `load`; Overwrite calls `flush({ overwrite: true })`.
- Backups are now time-based (one per 10 minutes, ticket 03), not one per save, so `scripts/e2e-web.mjs` expects one Snapshot, and its "replace keeps the old version as a Snapshot" check was removed.
- Not verified: the real folder picker and permission prompt in a headed Edge/Chrome.
- **Follow-ups (done with ticket 06).** A: `save(name, data, baseHash, { force, snapshot })` makes the next flush take a Snapshot even inside the 10 minutes, but only when the save changed something; an Overwrite flush also takes one. Replacing a map from an opened Data file saves with `{ snapshot: true }`; Overwrite goes through `force`. The e2e check "replacing keeps the old version as a Snapshot" is back in `e2e-web.mjs`. B: a read-only tab queues `navigator.locks.request('sheets-map-editor', …)`; when granted it reloads from disk, drops the banner (`platform().onEditor`) and can save; covered in `e2e-data-folder.mjs`. C: a `{ clash }` on create or restore comes back as `{ conflict: true, clash: true }`, and the UI shows the same Reload / Overwrite choice (`ClashChoice`, `storage.resolveClash`).
