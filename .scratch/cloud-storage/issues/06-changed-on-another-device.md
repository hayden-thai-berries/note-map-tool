# 06: "Changed on another device"

**What to build:** When a push is refused on the Base hash, the app asks: **Open theirs**, **Keep mine** (takes a Snapshot of theirs first, then overwrites) or **Save mine as a copy**. Nothing is merged automatically.

**Blocked by:** 05

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] The dialog says when and on which device the other save happened, if known
- [ ] Each choice leaves the cloud and the local copy equal
- [ ] "Keep mine" can be undone by restoring the Snapshot it took
- [ ] e2e with two browser contexts editing the same map
