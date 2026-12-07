# 03: Data folder: flush, Snapshots and the clash check

**What to build:** `dataFolder({ folder, openDriver, now, autoFlush = true, flushDelay = 1000, migrations = MIGRATIONS })` in `app/src/lib/store/folder.js`. It reads `sheets-map.db` (or creates it), opens the store on it, and returns the full Platform storage (store + `listSnapshots`, `readSnapshot`, `restore`) plus `flush({ overwrite })` → `{ ok, wrote }` or `{ clash: true }`, `reload()`, `lastBackup()`, `close()`, `readOnly`, and `openCopy(bytes)` (ticket 04). Saves mark the database dirty; a flush writes the whole file atomically after `flushDelay` ms (default 1000), combining saves.

**Blocked by:** 02

**Status:** ready-for-agent

**Tests (already written):** `scripts/test-store-folder.mjs` (memory folder, fake clock). When it passes, add it to `npm run verify`.

- [ ] An empty folder gets a new, migrated `sheets-map.db` on the first flush, not before
- [ ] Unchanged saves never write the file; several saves inside `flushDelay` → one write
- [ ] Snapshot = copy of the file as it was before the flush, in `backups/<stamp>Z.db`; taken on the first flush of the session and then only if the last is older than 10 minutes
- [ ] Newest 20 Snapshots kept; `pre-*` backups are not counted or deleted
- [ ] `listSnapshots(name)` lists only backups that contain that map, newest first, with `time`; `readSnapshot` returns that map's Data file; `restore` is a normal save and can be undone
- [ ] Before each write the file's `modified` is compared with the last seen value; if different, the flush is refused with `{ clash: true }` and nothing is written; `flush({ overwrite: true })` writes anyway, `reload()` reopens from disk
- [ ] `lastBackup()` gives the time of the newest Snapshot or null
- [ ] `scripts/test-platform.mjs` gains the Data folder (memory folder, node driver) as an implementation; its Snapshot case is changed to the new timing rule, the other cases pass unchanged
