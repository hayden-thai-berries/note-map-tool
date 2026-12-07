# Spec: Local SQLite in a Data folder

Status: ready-for-agent

Decisions: ADR 0006 (supersedes ADR 0005), updates to ADR 0001 and 0003. Architecture, schema and build order: `docs/PLAN-local-sqlite.md`. Tickets: `issues/01` to `issues/11`. Test cases written first: `scripts/test-store-*.mjs`. Terms follow `GLOSSARY.md`.

## Problem Statement

I use the app mostly in a browser on my Windows work PC, and on my Mac to develop and test. My maps are in browser storage (lost if browsing data is cleared) or as JSON Data files in a Map folder. I want them in a proper relational database, not JSON blobs, but I don't need sharing, sign-in or a hosted database. I move between machines rarely and am happy to copy one file.

## Solution

I pick a Data folder once. All my maps live in `sheets-map.db` there, in relational tables, and backups are kept beside it. The web build runs on my machine at `http://localhost:4173` in Edge or Chrome; the Mac app (and later a Windows app) uses the same kind of folder. To move to the other machine I copy `sheets-map.db` and open it there. AI keeps working, with the key stored on each machine and never in the file.

## User Stories

### The Data folder

1. As the map owner, I want to pick a Data folder the first time I open the app, so that I know where my maps are on disk.
2. As the map owner, I want the app to reopen the same folder next time, asking at most for permission, so that I don't pick it every day.
3. As the map owner, I want all my maps in one `sheets-map.db` file in that folder, so that backing up or moving them is copying one file.
4. As the map owner, I want my maps to survive clearing the browser's data, so that a browser clean-up never loses work.
5. As the map owner, I want to change the Data folder from the app, so that I can move my data somewhere else.
6. As the map owner, I want a clear message in Firefox (or any browser without folder access) saying to use Edge or Chrome, so that I don't think the app is broken.
7. As the map owner, I want the web build to always run on port 4173 and refuse to start on another one, so that it always finds the folder I picked.

### Saving

8. As the map owner, I want saving to behave as today (a modal's Save writes at once, refused if the map changed since I loaded it), so that nothing I rely on changes.
9. As the map owner, I want a save that changes nothing to write nothing, so that the disk is not used for no reason.
10. As the map owner, I want only what I changed to be written to the tables, so that saving stays fast as maps grow.
11. As the map owner, I want several quick saves to become one write to the file, so that rapid edits don't hammer the disk.
12. As the map owner, I want the file never left half-written if the browser or machine crashes during a save, so that I never lose the whole database.
13. As the map owner, I want only one browser tab able to edit, with other tabs read-only and saying so, so that two tabs can't overwrite each other.
14. As the map owner, I want to be told if `sheets-map.db` was changed outside this window since I opened it, and choose Reload or Overwrite, so that I never overwrite a newer file silently.

### Snapshots and backups

15. As the map owner, I want a Snapshot taken on the first save of a session and then at most every 10 minutes, so that Snapshots cover real history instead of every click.
16. As the map owner, I want the newest 20 Snapshots kept in `backups/`, so that the folder doesn't grow forever.
17. As the map owner, I want to list a map's Snapshots and restore one as today, and undo the restore, so that Snapshots still work for each map.
18. As the map owner, I want to see when the last backup was taken, so that I trust my data is protected.

### Moving between machines

19. As the map owner, I want to open a `sheets-map.db` copied from my other machine, so that I can continue there.
20. As the map owner, I want the current file backed up before a copied one replaces it, so that a wrong copy is never a loss.
21. As the map owner, I want a file that is not a Sheets Map database refused with a clear message, so that I can't break my data by opening the wrong file.
22. As the map owner, I want a file from an older app version upgraded (after a backup), so that old copies still open.
23. As the map owner, I want a file from a newer app version opened read-only with "update the app", so that an old app never damages newer data.
24. As the map owner, I want Download / Open / Export of one map as a `.json` Data file to keep working, so that I can still share or inspect one map.

### Moving existing maps in

25. As the map owner, I want an "Import existing maps" offer on first run with an empty folder, so that my current maps come with me.
26. As the map owner, I want to import the maps from the old browser storage, so that maps I made in the web build are kept.
27. As the map owner, I want to import Data files (`.json`) I choose, such as `data/work.json`, so that the Mac app's maps are kept.
28. As the map owner, I want importing to keep every id and to leave the source untouched, and to be safe to repeat, so that Links, Tickets and Flow steps still point at the right Cards.

### The data in the database

29. As the map owner, I want every kind of Entry in its own table, so that I can query and export it with plain SQL.
30. As the map owner, I want the database to refuse broken references, so that bad data can't creep in.
31. As the map owner, I want a map saved and loaded back to be identical to the Data file, so that switching storage changes nothing about my maps.
32. As the map owner, I want removed Entries kept and restorable as today, so that Removed still works.
33. As the map owner, I want no files or images stored in the database, only links, so that the file stays small.

### AI

34. As the map owner, I want AI to work in the web build with my DeepSeek key, so that I can generate and edit Flows at work.
35. As the map owner, I want the key kept in the browser (web) or the system keychain (apps) and never in `sheets-map.db`, so that copying the file never copies my key.
36. As the map owner, I want AI settings to show only the last 4 characters of the key, with Test and Remove, so that I can check and change it safely.

### Apps

37. As the map owner, I want the Mac app to use a Data folder and `sheets-map.db` the same way, so that a file made in the browser opens in the app and back.
38. As the map owner, I want a Windows app later, so that I can stop using the browser at work.

## Implementation Decisions

- **Store module** (`app/src/lib/store/`): `migrations.js` (numbered SQL, `SCHEMA_VERSION`, `migrate(driver)`), `store.js` (`openStore(driver)`: the Platform storage contract over the tables), `folder.js` (`dataFolder(...)`: load/flush the file, Snapshots, clash check, open a copied file), `columns.js` and `canonical.js` (moved from `lib/cloud/`).
- **Driver interface** (every driver implements it): `exec(sql)`, `all(sql, params)` → rows as plain objects, `run(sql, params)` → `{ changes }`, `bytes()` → the whole database as `Uint8Array`, `close()`. A driver factory `open(bytes | null)` gives a driver. Drivers: `node:sqlite` (`scripts/lib/node-sqlite-driver.mjs`, tests), `sqlite-wasm` (web and the Tauri webview).
- **Folder interface** (`read(path)` → bytes or null, `write(path, bytes)` atomic, `list(dir)`, `remove(path)`, `modified(path)` → number or null): a memory folder for tests, File System Access on the web, Rust commands in Tauri.
- **Clock and timers are injected** (`now()`, `flushDelay`), so tests run without waiting.
- **Base hash** stays `sha256(dataText(data))`, stored in `maps.base_hash`.
- **Short lists** are JSON-array text columns; `ticket_extra` and `meta` are JSON text. Nothing else is JSON.
- **The database identifies itself**: `PRAGMA application_id` is set to a fixed Sheets Map value, and `PRAGMA user_version` to `SCHEMA_VERSION`.
- **Web**: `@sqlite.org/sqlite-wasm` loaded in a Web Worker; the folder handle kept in IndexedDB; `navigator.storage.persist()` requested; Web Locks for the single editor; `npm run serve` = `vite preview --port 4173 --strictPort`.
- **Tauri**: the same `sqlite-wasm` driver in the webview; the Rust core gives only folder commands (`folder_read`, `folder_write`, `folder_list`, `folder_remove`, `folder_modified`) confined to the chosen Data folder. `keyring` (already macOS and Windows) keeps the AI key.
- **AI on the web**: the key in browser storage for the origin, provider called with `fetch`; prompt building and answer checks reuse `lib/ai.js`.

## Testing Decisions

- **Tests first**: `scripts/test-store-*.mjs` was written before any code. It drives `openStore`, `dataFolder` and `migrate` through `node:sqlite`, and covers the schema, exact round trip on `data/*.json` and the rich map, changed rows only, the no-op save, flush coalescing, atomic writes, Snapshot timing and rotation, restore, the modified-time clash, schema versions and opening a copied file.
- **The existing Platform contract** (`scripts/test-platform.mjs`) gains the local store as an implementation; its Snapshot case is changed to the new timing rule.
- **The same contract on the other drivers**: the web e2e opens a real Data folder (Chrome's File System Access works in headless mode with a pre-granted handle, or through a test folder injected like `window.__sheetsMapPlatform`); `cargo test` runs the driver commands on a temp folder.
- **The rich map** (every kind of Entry, every kind in Removed) moves to `scripts/lib/rich-map.mjs` so every suite uses the same one.

## Out of Scope

- Sync or sharing between machines, merging two copies, sign-in.
- Hosting the web build anywhere but localhost.
- Storing files or images.
- The iPad app.
