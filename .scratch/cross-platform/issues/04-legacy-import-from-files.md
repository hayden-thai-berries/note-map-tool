# 04: Legacy import from files you open

**What to build:** The user can import an old map by picking its legacy files (map Markdown, and optionally its flows Markdown and tickets JSON) from their device, without the local server. The import runs the same checks as today and proves nothing is lost before saving the new Data file.

**Blocked by:** 02 (Web version works with no server)

**Status:** ready-for-agent

Phase: 1 (macOS + Web). Needed for migration: maps that only exist as legacy files must still be importable once the server is gone.

- [ ] An "Import legacy map" action accepts the map Markdown plus optional flows and tickets files
- [ ] The existing import and its lossless check run unchanged; any loss is shown before anything is saved
- [ ] The imported map is saved as a new Data file through the Platform (never over an existing one)
- [ ] The legacy files are only read, never changed
- [ ] Works on browser storage and with the local server; e2e covers importing the demo legacy files and matching the Export back to them
