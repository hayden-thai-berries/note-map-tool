# 02: load_map and save_map with an exact round trip

**What to build:** Postgres functions `load_map(map_id)` → Data file + Base hash, and `save_map(map_id, data, base_hash)` that checks the hash, takes a Snapshot (newest 20 kept), and writes every table in one transaction. Both run as the caller so row-level security applies.

**Blocked by:** 01

**Status:** done

This ticket is the gate: like the legacy import check in `verify`, nothing else ships until the round trip is exact.

- [x] Round trip: every `data/*.json` → `save_map` → `load_map` gives a file equal to the original (same order via `sort`, Removed entries via `removals` and `removal_id`)
- [x] A field with no column makes the round trip fail (test with an invented field)
- [x] `save_map` with a stale Base hash is refused and changes nothing
- [x] A failure halfway (bad foreign key) rolls back everything, including the Snapshot
- [x] `restore` puts a Snapshot back through `save_map`
- [x] Runs in `npm run verify` against the local Supabase

## Done: how it was built

- `supabase/migrations/20261129010000_load_save_map.sql`: `load_map`, `create_map`, `save_map`, `list_snapshots`, `read_snapshot` (public, SECURITY INVOKER, execute for `authenticated` only) and helpers in `private`. `save_map(p_map_id, p_data, p_base_hash, p_new_hash, p_force default false)` (the defaulted parameter is last, as Postgres requires).
- The Base hash is a version token made by the client (sha256 of the Data file text) and stored in `maps.base_hash`; load returns it as stored.
- A field with no column makes `save_map`/`create_map` raise (`check_keys`), so nothing is stored and nothing is dropped silently. The round trip test also checks this through the Platform.
- Adapter: `app/src/lib/platform/cloud.js` (online only, not wired into `initPlatform`). Test sessions: `scripts/lib/cloud-session.mjs` (local service_role key read from `supabase status`, TOTP computed with `otpauth`).

### Round-trip rule (option A, decided by the user)

Load emits the app's normal shape: fields the app always writes are always present (null when empty); optional fields (`columns.js` `optional`) are omitted when null. Equality is `canonical()` (`app/src/lib/cloud/canonical.js`) applied to both sides:

- object key order is ignored;
- for optional fields, null is the same as absent;
- for the lists ticket `log`, flow `notes`, card `docs`, department `members` and root `flowLinks`, an empty list is the same as absent;
- nothing else is normalised: array order, numbers, strings and the nulls of always-present fields must match exactly.
