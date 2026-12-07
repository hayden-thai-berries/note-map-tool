# 07: Upload to cloud

**What to build:** For a local-only map, an **Upload to cloud** action. It is manual, never automatic, and safe to run again (ids are kept). After upload the map is read back with `load_map` and compared with the local copy.

**Blocked by:** 05

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] Works for maps in browser storage and in the Map folder (`data/demo`, `finance`, `work`, `test`)
- [ ] Read-back mismatch shows exactly which Entries differ and leaves the local copy untouched
- [ ] Uploading a map that already exists in the cloud goes through the "Changed on another device" choice
