---
status: accepted
---

# Each install keeps its maps in one SQLite file in a Data folder

All maps live in one SQLite database file, `sheets-map.db`, in a **Data folder** the person picks once. The file uses the relational schema designed for Postgres in ADR 0005 (one table per kind of Entry), and it is the only copy: there is no server, no sign-in and no sync. Each install (the web build at `http://localhost:4173` in Edge or Chrome, the macOS app, later the Windows app) has its own Data folder. Maps move between machines by copying the `.db` file and opening it, which replaces the maps on that machine after backing them up.

This supersedes ADR 0005. ADR 0001 still describes the Data file (`.json`), which stays the format for Open / Download / Export and for importing old maps.

## Why

One person uses the app, on a work Windows PC (in the browser) and a Mac (to develop and test), and does not need the same map on both at once. The data is small (about 125 KB of Data files today). A hosted database, sign-in and an offline sync engine were cost without a use. The relational schema was still wanted over JSON blobs, so the tables move into SQLite instead of being dropped.

## Considered Options

- **Keep Supabase (ADR 0005)**: shared maps on every device, but needs sign-in, row-level security, a local copy, an outbox and conflict handling for a single user who does not need sharing. Shelved, not deleted: branch `feat/cloud-storage` and its migrations stay.
- **Data files (`.json`) in a Map folder, as phase 1 built**: least new work and human-readable, but the data stays JSON, not tables.
- **SQLite stored in browser storage (OPFS), with a backup file copied out**: page-level writes, but two copies that can drift, data lost on "clear browsing data", and the data is tied to one exact origin, so a changed port looks like lost maps.
- **A local Node server that writes the file**: works in any browser, but brings back the server that ADR 0004 removed.
- **The mapping between Data file and tables in both JavaScript and Rust**: rejected; it lives once in JavaScript.
- **`rusqlite` in the Tauri apps** (decided at first, changed on 2026-12-07 before it was built): native SQLite writes only changed pages, but the store code is synchronous and every call into Rust is asynchronous, so it meant a second engine, an asynchronous rewrite of tested code and one call into Rust per SQL statement. At about 0.5 MB the saving is invisible. Rejected for now; switching later changes no data.

## Consequences

- **One schema, one engine in the app.** Numbered SQL migrations in `app/src/lib/store/migrations.js` run on `sqlite-wasm` with the database held in memory, in the browser AND inside the Tauri apps' webview, and on `node:sqlite` in tests. The Tauri Rust core only reads and writes the files in the Data folder and keeps the AI key. `PRAGMA user_version` is the schema version. Opening an older file backs it up and migrates it; opening a newer one is read-only.
- **The Data folder** holds `sheets-map.db` and `backups/`. The web build reaches it through the File System Access API (Edge and Chrome only; Firefox gets a read-only message). The browser remembers only which folder was picked.
- **Saving**: the storage contract is unchanged (`listMaps`, `load`, `save` with the Base hash, `create`, Snapshots, `restore`). A save that changes nothing writes nothing; a save writes only the rows that changed; saves within about a second become one file write; the file is replaced atomically.
- **Snapshots** are dated copies of the whole `.db` in `backups/`, at most one every 10 minutes plus the first save of a session, newest 20 kept. This replaces "a Snapshot per save" (ADR 0002 is otherwise unchanged).
- **Two writers**: only one browser tab edits (Web Locks); the others are read-only. Before each write the file's modified time is checked; if something else changed it, the person gets ADR 0002's Reload / Overwrite choice.
- **Short text lists** (Department description lines, Sheet details, `usedBy`, Flow teams and unreadable lines, Ticket `formerIds`) are JSON-array text columns with `json_valid` checks. Every Entry is still its own row.
- **No files or images in the database**, only links. If `sheets-map.db` ever passes about 20 MB, or a save takes longer than 100 ms, the web driver moves to OPFS page-level writes; the schema and SQL do not change.
- **AI**: the DeepSeek (or Claude) key lives in browser storage for `localhost:4173` on the web, and in the macOS Keychain or Windows Credential Manager in Tauri. It is never written to `sheets-map.db`, so copying the file never copies the key. The web calls the provider directly (DeepSeek allows calls from `http://localhost:4173`). This updates ADR 0003.
- **The web build runs locally** with `npm run serve` on port 4173 (`strictPort`); nothing is deployed. Vercel, Supabase Auth, row-level security and Edge Functions are gone.
- Removed now: `app/src/lib/platform/cloud.js`, `supabase/`, the `pg` and `otpauth` dev dependencies, and the cloud cases in the tests. The Map-folder Data-file storage in the Rust core and browser-storage maps are replaced; their maps come in through **Import existing maps**.
