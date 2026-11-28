# Plan: Cloud storage on Supabase

Status: designed, not started. Branch `feat/cloud-storage` (from `feat/touch-ui`). Tickets 01 to 11 in `.scratch/cloud-storage/issues/` (spec: `.scratch/cloud-storage/spec.md`). Decisions: [ADR 0005](adr/0005-relational-postgres-on-supabase.md), the updates to [ADR 0003](adr/0003-ai-calls-only-from-the-server.md), [ADR 0001](adr/0001-one-json-data-file-per-map.md) and [ADR 0004](adr/0004-tauri-shell-replaces-local-server.md). Terms follow `GLOSSARY.md`.

## Goal

Open and edit the same maps from the web, macOS, Windows and iPad. Maps live in Supabase Postgres as relational tables. Each device keeps a local copy and works offline. One person, signed in with two factors. AI works on every platform through one Edge Function holding the keys in Vault.

## Architecture

```mermaid
flowchart LR
    V[Vercel<br/>static SPA + CSP header] -- "loads page" --> B[SPA<br/>browser / Mac / Windows / iPad]
    B <-- "local copy" --> L[(Browser storage<br/>or Map folder)]
    B -- "login: email code + authenticator" --> AU[Supabase Auth]
    B -- "load_map / save_map (token, RLS)" --> DB[(Postgres<br/>17 tables + RLS)]
    B -- "AI prompt (token)" --> F[Edge Function ai]
    B -- "set key (token)" --> FS[Edge Function ai-settings]
    FS --> VA[(Vault)]
    F --> VA
    F --> P[Claude / DeepSeek]
```

- Vercel serves files only. It never talks to Supabase; it only bakes the Supabase URL and **public** key into the build.
- The page is not trusted: access is the user's token plus row-level security on every row.
- The service-role key and AI keys never leave Supabase.

## Schema

All tables have row-level security. Keys are `(map_id, id)` with the app's own text ids; foreign keys within a map are `(map_id, <x>_id)`. Lists in the Data file are ordered by `sort`.

```mermaid
erDiagram
    maps ||--o{ departments : has
    departments ||--o{ members : has
    departments ||--o{ functions : "split into"
    maps ||--o{ cards : has
    departments ||--o{ cards : owns
    functions ||--o{ cards : groups
    members ||--o{ cards : "owner (optional)"
    cards ||--o{ card_docs : "documented by"
    cards ||--o{ links : "from"
    cards ||--o{ links : "to"
    maps ||--o{ flows : has
    flows ||--o{ flow_steps : has
    cards ||--o{ flow_steps : "used in"
    flow_steps ||--o{ step_arrows : "trigger / back"
    flows ||--o{ flow_notes : has
    flows ||--o{ flow_links : "leads to"
    maps ||--o{ tickets : has
    cards ||--o{ tickets : "target"
    departments ||--o{ tickets : "target"
    tickets ||--o{ ticket_logs : has
    maps ||--o{ removals : "Removed log"
    removals ||--o{ cards : "removal_id"
    removals ||--o{ links : "removal_id"
    removals ||--o{ flows : "removal_id"
    removals ||--o{ flow_steps : "removal_id"
    removals ||--o{ flow_notes : "removal_id"
    removals ||--o{ flow_links : "removal_id"
    removals ||--o{ tickets : "removal_id"
    maps ||--o{ snapshots : has

    maps {
        text id PK
        uuid user_id FK "auth.users"
        text title
        int schema_version
        int ticket_next_id
        jsonb ticket_extra
        jsonb meta
        text base_hash
        timestamptz updated_at
    }
    departments {
        text map_id PK
        text id PK
        text name
        text_arr text "description lines"
        numeric sort
    }
    members {
        text map_id PK
        text id PK
        text department_id FK
        text name
        text role "optional"
        text email "optional"
        numeric sort
    }
    functions {
        text map_id PK
        text id PK
        text department_id FK
        text title "nullable"
        text note
        numeric sort
    }
    removals {
        text map_id PK
        text id PK
        text kind "sheet|app|link|ticket|flow|flowlink|step|note"
        text label
        text removed_at "as stored"
        text flow_id FK "optional"
        numeric sort "list order"
    }
    cards {
        text map_id PK
        text id PK
        text kind "sheet | app"
        text name
        text department_id FK "null for app"
        text function_id FK "null for app"
        text owner
        text owner_member_id FK "optional"
        text_arr details
        text crit
        text url
        text note
        text type "doc|excel|pdf|other, null = Google Sheet"
        text_arr used_by "legacy import field"
        numeric sort
        text removal_id FK "null = live"
    }
    card_docs {
        text map_id PK
        text card_id PK
        int pos PK
        text label
        text url
    }
    links {
        text map_id PK
        text id PK
        text from_card_id FK
        text from_name
        text to_card_id FK
        text to_name
        text label
        numeric sort
        text removal_id FK
    }
    flows {
        text map_id PK
        text id PK
        text title
        text every
        text note
        text layout "swimlane | free"
        text brief
        text draft
        text_arr teams
        text_arr unreadable
        numeric sort
        text removal_id FK
    }
    flow_steps {
        text map_id PK
        text id PK
        text flow_id FK
        text team
        text title
        text day
        text sheet_id FK
        text sheet_name
        text ticket
        text note
        bool standalone
        text kind "start|end|decision"
        numeric x
        numeric y
        numeric w
        numeric h
        text shape
        numeric sort
        text removal_id FK
    }
    step_arrows {
        text map_id PK
        text step_id PK
        text dir PK "trigger | back"
        int pos PK
        text to_step_id FK
        text to_team
        text msg
    }
    flow_notes {
        text map_id PK
        text id PK
        text flow_id FK
        text step_id FK
        text text
        numeric x
        numeric y
        numeric sort
        text removal_id FK
    }
    flow_links {
        text map_id PK
        text id PK
        text from_flow_id FK
        text to_flow_id FK
        text from_step_id FK
        text label
        numeric sort
        text removal_id FK
    }
    tickets {
        text map_id PK
        text id PK
        text title
        text type
        text status
        text owner
        text url
        text target_card_id FK
        text target_department_id FK
        text target_raw
        text notes
        text description
        text priority
        text project
        text_arr former_ids
        text requested_by
        text requested
        text decision
        text blocked
        text updated
        numeric sort
        text removal_id FK
    }
    ticket_logs {
        text map_id PK
        text ticket_id PK
        int pos PK
        text date
        numeric hours
        text note
    }
    snapshots {
        uuid id PK
        text map_id FK
        jsonb data
        text base_hash
        timestamptz created_at
    }
    ai_settings {
        uuid user_id PK
        text provider "claude | deepseek"
        text model
        text key_hint_claude "last 4"
        text key_hint_deepseek "last 4"
    }
```

The migration is `supabase/migrations/20261129000000_schema_and_rls.sql`; the Data file field to column mapping is `app/src/lib/cloud/columns.js`, checked against every `data/*.json` by `scripts/test-db-schema.mjs`. Ticket 02's round trip is the proof: any field in a Data file that has no column fails it.

### Removed

The Data file's `removed` list is an ordered log, not a flag. Each record has its own id, a kind, a label, a removed-at text and, for a step or note, the Flow it sat in; a Sheet record carries its Links and a Flow record carries its Flow connections. In the database that is the `removals` table (`sort` keeps the list order). The removed Entry stays a normal row in its own table, with its children (a removed Flow keeps its steps and notes), and a nullable `removal_id` pointing at its `removals` row; bundled Links and Flow connections carry the same `removal_id`. Live means `removal_id IS NULL`; restoring deletes the `removals` row after clearing `removal_id`. Tickets and steps may still point at a Card that is Removed: the row exists, so the foreign keys hold. All foreign keys inside a map are deferrable, so `save_map` can write in any order.

### Constraints that mirror `validate()`

- `cards.kind = 'app'` ⇒ `department_id`, `function_id`, `type` are null.
- A Card's `function_id` belongs to its `department_id` (composite foreign key on `functions (map_id, id, department_id)`).
- `links`: `from_card_id` or `from_name` is set; the same for `to`.
- `flows.layout = 'free'` ⇒ every step has `x, y` and `w, h ≥ 20` (checked in `save_map`).
- `flow_links.from_flow_id <> to_flow_id`.
- `tickets`: at most one of `target_card_id`, `target_department_id`.
- `card_docs.url` is not empty; `members.name` is not empty.
- Enum checks: card `kind` and `type`, flow `layout`, step `kind` and `shape`, arrow `dir`, removal `kind`, AI `provider`.

### Row-level security

- `maps`: `user_id = auth.uid()` and `auth.jwt()->>'aal' = 'aal2'`.
- Every other map table (including `snapshots`): its `map_id` belongs to a map that passes the rule above, through `private.owns_map(map_id)` (security invoker, in the unexposed `private` schema).
- `ai_settings`: `user_id = auth.uid()` and `aal2`. Vault is not exposed through the API.
- `anon` has no grants on any table; `authenticated` has the table grants and row-level security does the filtering. Public sign-up is off.
- `save_map` and `load_map` run as the caller (security invoker), so row-level security applies inside them. Helpers live in a schema that is not exposed.

## Rules that apply to every ticket

- **The storage seam stays the same**: `listMaps`, `load` → `{data, baseHash}`, `save(map, data, baseHash)` refused on a changed hash, `listSnapshots`, `restore`. The Supabase adapter is one more adapter.
- **The local copy works offline.** No ticket may make the app depend on being online.
- **Tests never touch the hosted project.** They run against a local Supabase in Docker (`supabase start`).
- `npm run verify` and `npm run e2e` pass before every commit. Conventional Commits. Push to origin only; never merge into `main` without asking.

## Build order

```mermaid
flowchart LR
    T1[01 Migrations + RLS] --> T2[02 load_map / save_map<br/>round trip]
    T1 --> T3[03 Email-code sign-in]
    T3 --> T4[04 Authenticator]
    T2 --> T5[05 Supabase adapter<br/>+ local copy]
    T4 --> T5
    T5 --> T6[06 Changed on another device]
    T5 --> T7[07 Upload to cloud]
    T4 --> T8[08 AI settings + Vault + ai]
    T8 --> T9[09 Mac uses ai,<br/>keychain removed]
    T5 --> T10[10 Hardening]
    T8 --> T10
    T10 --> T11[11 Deploy to Vercel]
```

## What only you can do

- Create the hosted Supabase project and give the URL and public key to the build.
- Turn off public sign-up and create your account in the Supabase dashboard.
- Link an authenticator app on first sign-in.
- Paste your DeepSeek (and, if wanted, Claude) key into AI settings; keep the DeepSeek balance small.
- Connect the repo to Vercel and set the two Supabase environment variables.
