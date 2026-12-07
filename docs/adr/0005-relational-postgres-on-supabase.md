---
status: superseded by 0006
---

# Cloud storage is a relational Postgres schema on Supabase

Maps are stored online in Supabase Postgres as a relational schema of 17 tables, one table per kind of Entry (Departments, Members, Functions, Cards, Links, Flows, steps, Tickets and so on), so the same maps can be opened from the web, macOS, Windows and iPad. The app still works on a whole map at a time: `load` rebuilds the Data file from the tables and `save` writes it back through one Postgres function, `save_map(map_id, data, base_hash)`, in a single transaction that checks the Base hash and takes a Snapshot first. The Data file stays the format for the local copy, Open / Download, Export and Snapshots. One person uses it, signed in with an emailed code plus an authenticator-app code; row-level security limits every row to that login.

This replaces ADR 0001 for online storage only. ADR 0001 still describes the local copy and the file format.

## Considered Options

- **One row per map holding the whole Data file as `jsonb`**: no rewrite, Snapshots and the Base hash stay trivial. Rejected because a well-designed relational schema was wanted first: foreign keys and check constraints in the database, plain SQL joins for the planned handover / manual-process export, and reports across maps without `jsonb` queries.
- **A document store (Firestore, MongoDB Atlas)**: a map fits one document, but there are no foreign keys, transactions are limited and it ties the app to one vendor's API. Rejected.
- **GraphQL in front of the database**: useful when many screens each need different slices of linked data. The app loads and saves whole maps, so it would add a layer with no gain. Supabase's generated REST API and RPC calls are enough.
- **SSR (for example Next.js) instead of the SPA**: Tauri can only bundle a static build, SSR breaks offline use, and the app is private behind login, so there is nothing to index. Rejected; a future public read-only page could be its own small SSR route.
- **End-to-end encryption of map data**: hides the data from database admins, but turns every column into ciphertext, losing joins, constraints and server-side export. Rejected; HTTPS, Supabase disk encryption and row-level security are enough for this data.

## Consequences

- **Schema** (`supabase/migrations/`): `maps`, `departments`, `members`, `functions`, `cards`, `card_docs`, `links`, `flows`, `flow_steps`, `step_arrows`, `flow_notes`, `flow_links`, `tickets`, `ticket_logs`, `removals`, `snapshots`, `ai_settings`. Every key is `(map_id, id)` and keeps the app's own text ids. Sheets and Apps share `cards` (by `kind`). Removed is an ordered log: `removals` holds each record (kind, label, removed-at, optional flow), the removed Entry stays a row in its own table with a nullable `removal_id` pointing at it, and bundled Links and Flow connections share that `removal_id`; live means `removal_id IS NULL`. Owner and Team stay text; a Ticket's Target is `target_card_id` or `target_department_id` (at most one) or `target_raw`. Short lists are `text[]`. Snapshots are one `jsonb` copy of the whole map, newest 20.
- **Exact round trip**: Data file → tables → Data file must give an identical file. A field with no column fails that test; there is no catch-all `jsonb` column on Entries. Changing the format now means a SQL migration as well as a `schemaVersion` step.
- **Offline first**: the existing adapters (browser storage, Map folder) become the local copy. Saves land there first and are pushed when online; a push refused on the Base hash asks: open theirs, keep mine (Snapshot first) or save as a copy. Nothing is merged automatically.
- **Security**: the SPA talks to Supabase directly with the public key and the user's token. Row-level security is on every table and requires the two-factor level (`aal2`); public sign-up is off; the service-role key never leaves Supabase; a test fails `verify` if any table lacks row-level security or a policy. Vercel only serves static files, with a strict Content-Security-Policy.
- **Server code** runs only as Supabase Edge Functions (`ai`, `ai-settings`, see the update to ADR 0003). Vercel Functions may be added later (export, cron) only if they forward the user's token and never hold the service-role key or AI keys.
- **Cost and limits**: Supabase free tier pauses after about a week unused; the app shows "waking the database…" instead of an error.

## Superseded (2026-12-07)

Replaced by [ADR 0006](0006-local-sqlite-in-a-data-folder.md): no sharing is needed, so each install keeps its maps in a local SQLite file. The relational schema designed here is reused in SQLite. Branch `feat/cloud-storage` keeps this design and its migrations.
