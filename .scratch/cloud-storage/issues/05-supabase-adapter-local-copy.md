# 05: Supabase storage adapter on top of the local copy

**What to build:** A `supabase` storage adapter behind the existing seam. When signed in, every save goes to the local adapter (browser storage or Map folder) first and is then pushed with `save_map`. A save that could not be pushed is marked "not synced" and retried when online. Opening a map pulls the newer version.

**Blocked by:** 02, 04

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] No view changes how it calls storage; the seam's contract is unchanged
- [ ] Offline: saving works, the map shows "not synced", and it pushes on reconnect
- [ ] A paused free-tier project shows "waking the database…" and retries, not an error
- [ ] `listMaps` shows cloud maps and local-only maps, marked as such
- [ ] e2e: edit offline, go online, the push lands; a second browser sees the change
