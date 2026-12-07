# 02: Store: exact round trip and changed rows only

**What to build:** `openStore(driver)` in `app/src/lib/store/store.js`: the Platform storage contract (`listMaps`, `load`, `save`, `create`, `restore` via `common.js`) over the tables, using `columns.js` for the field → column mapping. In this ticket Snapshots are not handled (ticket 03 adds them in `folder.js`).

**Blocked by:** 01

**Status:** ready-for-agent

**Tests (already written):** `scripts/test-store.mjs`. When it passes, add it to `npm run verify`.

- [ ] Every `data/*.json` and the rich map come back `canonical`-equal and pass `validate()`; `load(...).hash` equals the hash `create` returned
- [ ] Removed keeps its order; a removed Entry stays a row with `removal_id`
- [ ] A field with no column is refused and nothing is written (the error names the field)
- [ ] A save that fails partway (bad reference, free-canvas step without size) changes nothing
- [ ] Stale Base hash → `{ conflict: true }`, nothing written; `force` overwrites; `create` never overwrites
- [ ] A save with the same Data file returns `{ ok, hash, unchanged: true }` and runs no write statement
- [ ] A save that changes one field of one Card changes only that row and `maps` (assert with `total_changes()`)
- [ ] Map names checked with `validName` as today

## Notes from ticket 01

- `flow_steps.standalone` is `INTEGER` 0/1 in SQLite: map `true`/`false` <-> 1/0 both ways, and keep absent as `NULL`.
- The free-canvas rule (a step on a free-canvas Flow needs `x`, `y`, `w`, `h`, and a minimum size) is NOT a table constraint. The store must check it before writing; the error text must contain "free canvas" (as `save_map` did in Postgres).
