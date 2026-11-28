# 02: load_map and save_map with an exact round trip

**What to build:** Postgres functions `load_map(map_id)` → Data file + Base hash, and `save_map(map_id, data, base_hash)` that checks the hash, takes a Snapshot (newest 20 kept), and writes every table in one transaction. Both run as the caller so row-level security applies.

**Blocked by:** 01

**Status:** needs-triage

This ticket is the gate: like the legacy import check in `verify`, nothing else ships until the round trip is exact.

- [ ] Round trip: every `data/*.json` → `save_map` → `load_map` gives a file equal to the original (same order via `sort`, Removed entries via `removals` and `removal_id`)
- [ ] A field with no column makes the round trip fail (test with an invented field)
- [ ] `save_map` with a stale Base hash is refused and changes nothing
- [ ] A failure halfway (bad foreign key) rolls back everything, including the Snapshot
- [ ] `restore` puts a Snapshot back through `save_map`
- [ ] Runs in `npm run verify` against the local Supabase
