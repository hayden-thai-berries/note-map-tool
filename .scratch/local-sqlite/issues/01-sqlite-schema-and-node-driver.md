# 01: SQLite schema and the node driver

**What to build:** The 15 tables from `docs/PLAN-local-sqlite.md` as numbered SQL migrations in `app/src/lib/store/migrations.js` (ported from `supabase/migrations/20261129000000_schema_and_rls.sql`, without `user_id`, row-level security, `snapshots` and `ai_settings`), a `migrate(driver)` that applies them and sets `application_id` and `user_version`, and the test driver `scripts/lib/node-sqlite-driver.mjs` on `node:sqlite`.

**Blocked by:** none

**Status:** ready-for-agent

**Tests (already written):** `scripts/test-store-schema.mjs`. When it passes, add it to `npm run verify`.

- [ ] Driver interface as in the spec: `open(bytes|null)` → `{ exec, all, run, bytes, close }`; `node:sqlite` has no serialize, so `open` / `bytes` go through a temp file (`VACUUM INTO`)
- [ ] Every migration runs in one transaction; `PRAGMA foreign_keys = ON` on every connection
- [ ] Export `MIGRATIONS` (array of SQL strings), `SCHEMA_VERSION` (= `MIGRATIONS.length`) and `SHEETS_MAP_APP_ID`; `migrate(driver, migrations = MIGRATIONS)` applies the ones above the file's `user_version` and sets `application_id` and `user_version`
- [ ] Six list columns are JSON-array text with `json_valid` / `json_type = 'array'` checks; `ticket_extra` and `meta` are JSON text
- [ ] The checks that mirror `validate()` are kept (Function in its Card's Department, Links with a start and end, no Flow linked to itself, free-canvas steps with position and size, non-empty doc URLs and Member names)
- [ ] Move `lib/cloud/columns.js` and `canonical.js` to `lib/store/` (leave re-exports in `lib/cloud/` until ticket 09); every table and column named in `columns.js` exists
- [x] Move `richMap()` out of `scripts/test-platform.mjs` into `scripts/lib/rich-map.mjs` (done with the tests)
