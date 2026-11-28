# 05: See and restore Snapshots

**What to build:** The user can see the Snapshots of the open map, newest first with their date and time, and restore one. Restoring takes a Snapshot of the current state first, so a restore can itself be undone by restoring again.

**Blocked by:** 02 (Web version works with no server)

**Status:** ready-for-agent

Phase: 1 (macOS + Web). Needed for migration: once the server is gone, Snapshots must be reachable from the app, not only from the folder on disk.

- [ ] Platform storage gains `listSnapshots(map)` and `restore(map, snapshot)`, in both implementations, and the contract suite covers them
- [ ] A Snapshots view (from the map's menu) lists Snapshots with local date and time
- [ ] Restore asks for confirmation, Snapshots the current state, writes the chosen version and reloads it
- [ ] Restore is refused like any save when the Data file changed since it was loaded
- [ ] Existing Snapshots taken by the local server are listed and restorable
