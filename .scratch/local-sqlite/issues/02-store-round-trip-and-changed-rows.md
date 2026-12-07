# 02: Store: exact round trip and changed rows only

**What to build:** `openStore(driver)` in `app/src/lib/store/store.js`: the Platform storage contract (`listMaps`, `load`, `save`, `create`, `restore` via `common.js`) over the tables, using `columns.js` for the field → column mapping. In this ticket Snapshots are not handled (ticket 03 adds them in `folder.js`).

**Blocked by:** 01

**Status:** done

**Tests (already written):** `scripts/test-store.mjs`. When it passes, add it to `npm run verify`.

- [x] Every `data/*.json` and the rich map come back `canonical`-equal and pass `validate()`; `load(...).hash` equals the hash `create` returned
- [x] Removed keeps its order; a removed Entry stays a row with `removal_id`
- [x] A field with no column is refused and nothing is written (the error names the field)
- [x] A save that fails partway (bad reference, free-canvas step without size) changes nothing
- [x] Stale Base hash → `{ conflict: true }`, nothing written; `force` overwrites; `create` never overwrites
- [x] A save with the same Data file returns `{ ok, hash, unchanged: true }` and runs no write statement
- [x] A save that changes one field of one Card changes only that row and `maps` (assert with `total_changes()`)
- [x] Map names checked with `validName` as today

## Notes from ticket 01

- `flow_steps.standalone` is `INTEGER` 0/1 in SQLite: map `true`/`false` <-> 1/0 both ways, and keep absent as `NULL`.
- The free-canvas rule (a step on a free-canvas Flow needs `x`, `y`, `w`, `h`, and a minimum size) is NOT a table constraint. The store must check it before writing; the error text must contain "free canvas" (as `save_map` did in Postgres).

## Implementation notes

- The Base hash is `sha256(dataText(x))` where `x` is the Data file as the store will give it back (built in memory before writing), so `load().hash` always equals what `create`/`save` returned.
- Rows are read in `sort` order (Departments, Members, Functions and Removed use their 1-based position as `sort`, as `save_map` did). Entries must keep sort order, so a test that appends an Entry gives it the highest `sort`.
- Write order: `UPDATE maps`, row updates (changed columns only), deletes (children first), inserts (parents first).
- `cards.owner_member_id` is not in `columns.js` and is written as NULL.
