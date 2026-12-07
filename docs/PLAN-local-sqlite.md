# Plan: Local SQLite in a Data folder

Status: built (tickets 01 to 11), apart from the manual checks in tickets 07 and 10. Branch `feat/local-sqlite` (from `feat/cloud-storage`). Decisions: [ADR 0006](adr/0006-local-sqlite-in-a-data-folder.md), with updates to [ADR 0001](adr/0001-one-json-data-file-per-map.md) and [ADR 0003](adr/0003-ai-calls-only-from-the-server.md); [ADR 0005](adr/0005-relational-postgres-on-supabase.md) is superseded. Spec: `.scratch/local-sqlite/spec.md`. Tickets: `.scratch/local-sqlite/issues/01..11`. Terms follow `GLOSSARY.md`.

## Goal

Keep every map in relational tables in one SQLite file, `sheets-map.db`, in a Data folder on the machine. No server, no sign-in, no sync. The main tool is the web build at `http://localhost:4173` in Edge or Chrome on a Windows work PC; the macOS app is for development and testing, and a Windows app follows. Maps move between machines by copying the file.

## Architecture

```mermaid
flowchart TB
    subgraph UI["Same React app on every platform"]
        V[Views] --> P["Platform contract<br/>listMaps · load · save · create<br/>listSnapshots · readSnapshot · restore"]
    end
    P --> S["store.js: Data file &lt;-&gt; tables<br/>(the only mapping, in JS)"]
    P --> F["folder.js: Data folder<br/>flush, Snapshots, clash check"]
    S --> D{SQLite driver}
    D -->|web and Tauri| W["sqlite-wasm<br/>database in memory"]
    D -->|tests| N["node:sqlite"]
    F -->|web| FSA["File System Access API"]
    F -->|Tauri| IO["Rust file I/O"]
    F -->|tests| MEM["memory folder"]
    FSA --> DF
    IO --> DF
    subgraph DF["Data folder (real disk)"]
        DB[("sheets-map.db")]
        BK["backups/<br/>2026-12-07T143000Z.db ..."]
    end
```

- On the web, the whole database is held in memory by `sqlite-wasm` and written back to the file whole: about 0.5 MB today.
- The Tauri apps run the same `sqlite-wasm` in their webview. The Rust core only exposes file commands for the Data folder (and keeps the AI key), so the app and the web build share one engine and one code path. `rusqlite` was considered and set aside (ADR 0006).
- The browser stores only the folder handle, in IndexedDB. The AI key stays in browser storage, never in the folder.

## Saving

```mermaid
flowchart TD
    A[Save in a modal / toolbar] --> B{Data file changed<br/>since load?}
    B -- no --> Z[Return ok, same hash<br/>nothing written]
    B -- yes --> C{Base hash matches<br/>maps.hash?}
    C -- no --> X[conflict]
    C -- yes --> E["One transaction:<br/>insert / update / delete only the changed rows<br/>maps.base_hash = sha256(Data file)"]
    E --> G["Mark dirty, schedule a flush<br/>(saves within ~1 s become one)"]
    G --> H{File's modified time<br/>still what we last saw?}
    H -- no --> Y["Changed outside the app:<br/>Reload / Overwrite (ADR 0002)"]
    H -- yes --> I{Snapshot due?<br/>first flush of the session,<br/>or last one older than 10 min}
    I -- yes --> J["Copy the previous file into backups/<br/>keep the newest 20"]
    I -- no --> K
    J --> K["Write sheets-map.db atomically<br/>(temp file, then swap)"]
```

- **Base hash**: `sha256` of the Data file text, as today, stored in `maps.base_hash`.
- **Changed rows only**: the store loads the current rows of the map, compares them with the rows the new Data file produces (keyed by table and id), and runs only the needed `INSERT`, `UPDATE` and `DELETE` statements.
- **A Snapshot is the file as it was before the change**, so restoring it gives back that state. `listSnapshots(name)` lists the backups that contain that map; `readSnapshot(name, id)` opens that backup read-only and loads the map from it; `restore` saves it like any save, so a restore can itself be undone.

## Schema

The Postgres tables from ADR 0005 move into SQLite without `user_id`, row-level security, `snapshots` (now files) and `ai_settings` (the key stays on the device). That leaves **15 tables**. Every key is `(map_id, id)`, foreign keys are `DEFERRABLE INITIALLY DEFERRED`, and `PRAGMA foreign_keys = ON` is set on every connection.

```mermaid
erDiagram
    maps ||--o{ departments : has
    maps ||--o{ removals : "Removed log"
    maps ||--o{ flows : has
    maps ||--o{ tickets : has
    departments ||--o{ members : has
    departments ||--o{ functions : "split into"
    functions ||--o{ cards : groups
    members |o--o{ cards : owns
    cards ||--o{ card_docs : "documented by"
    cards ||--o{ links : "from / to"
    flows ||--o{ flow_steps : has
    flow_steps ||--o{ step_arrows : "trigger / back"
    flows ||--o{ flow_notes : has
    flows ||--o{ flow_links : "from / to"
    cards |o--o{ flow_steps : "used by step"
    tickets }o--o| cards : target
    tickets }o--o| departments : target
    tickets ||--o{ ticket_logs : has
    removals |o--o{ cards : "removed entry"
```

Changes from the Postgres DDL:

| Postgres | SQLite |
|---|---|
| `text[]` (6 columns) | `TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(col) AND json_type(col) = 'array')` |
| `jsonb` (`ticket_extra`, `meta`) | `TEXT CHECK (json_valid(...))` |
| `timestamptz` | ISO-8601 `TEXT` |
| `numeric` | `REAL` (hours, positions) |
| check constraints mirroring `validate()` | the same checks, in SQLite syntax |
| `uuid user_id`, RLS, policies, grants | removed |

`app/src/lib/cloud/columns.js` (field → column for every kind) and `canonical.js` (round-trip equality) move to `app/src/lib/store/` and are reused unchanged.

## Data folder

```
<Data folder>/
├── sheets-map.db                  the only copy of every map
└── backups/
    ├── 20261207T143000123Z.db     Snapshots: whole-file copies, newest 20
    ├── pre-migrate-v1-....db      taken before a schema migration
    └── pre-import-....db          taken before a copied .db replaces this one
```

- Pre-migration and pre-import backups use their own prefix and are not counted in the 20.
- Opening a `.db` copied from the other machine: check it is a Sheets Map database (`application_id`) and its schema version, back up the current file, replace it, reload.

## Rules that apply to every ticket

- **The storage seam stays the same.** Views call the Platform contract only; `test-platform.mjs` cases run on every new storage unchanged, except the Snapshot rule (every save → at most one per 10 minutes), which is a deliberate change.
- **Tests first.** The cases in `scripts/test-store-*.mjs` were written before the code (by Opus); a ticket is done when its cases pass. Do not weaken a case to make it pass; raise it in the ticket instead.
- **One mapping.** No Data file ↔ table logic in Rust.
- **No data in the repo or the build**: `sheets-map.db`, backups and keys never get committed.
- `npm run verify` and `npm run e2e` pass before every commit. Conventional Commits. Push the branch to origin only; never merge into `main` without being asked.

## Build order

```mermaid
flowchart LR
    T1[01 SQLite schema<br/>+ node driver] --> T2[02 store: round trip<br/>+ changed rows]
    T2 --> T3[03 Data folder:<br/>flush, Snapshots, clash]
    T3 --> T4[04 Schema version<br/>+ open a copied .db]
    T3 --> T5[05 Web: sqlite-wasm<br/>+ File System Access]
    T4 --> T6[06 Import existing maps]
    T5 --> T6
    T5 --> T8[08 AI in the web build]
    T3 --> T7[07 Tauri: Data folder<br/>file commands]
    T6 --> T9[09 Remove Supabase<br/>+ old storages]
    T7 --> T9
    T7 --> T10[10 Windows app + CI]
    T9 --> T11[11 Docs + glossary]
    T8 --> T11
```

01–04 are pure JavaScript, tested with `node:sqlite`. 05 is the first one you can use: the web build on `localhost:4173` with a Data folder.

## What only you can do

- Confirm Node.js can be installed on the work PC (needed for `npm run serve`). If not, ticket 10 (the Windows app) moves ahead of 05.
- Pick the Data folder the first time and allow access when Edge asks.
- Copy `sheets-map.db` between machines when you switch.
- Paste the DeepSeek key into AI settings on each machine.
