# 02: Web version works with no server

**What to build:** With no local server running, the app opens, creates maps, edits and saves them in browser storage. Saving keeps the same guarantees as today: a Snapshot before every save, the newest 20 kept, and a save refused when the Data file changed since it was loaded (Reload or Overwrite offered, edit kept). With the server running, the app still uses it.

**Blocked by:** 01 (Platform interface)

**Status:** ready-for-agent

Phase: 1 (macOS + Web).

- [ ] A browser-storage Platform implementation: Data files and Snapshots per map, 20-Snapshot limit, Base hash refusal, force overwrite
- [ ] Startup picks the local server when it answers, browser storage otherwise
- [ ] AI reports "off" on browser storage, with a short reason in the AI panel
- [ ] A shared Platform contract suite (save/load round trip, stale Base hash refused and nothing written, Snapshot per save and pruning to 20, dot-files and Snapshots never listed, names with path separators or parent references refused, `ai.status` never contains a key) runs against both implementations
- [ ] The e2e suites pass against the static web build's preview with browser storage, as well as against the local server
- [ ] A Data file saved through one implementation loads unchanged through the other
