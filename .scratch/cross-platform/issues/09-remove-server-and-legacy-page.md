# 09: Remove the local server and the legacy page

**What to build:** The app runs only as the macOS app and the web build. The Python server, its AI modules and tests, the launcher script, the legacy vanilla page and its styles and scripts, and the local-server Platform implementation are deleted. The legacy import (from opened files) and the legacy Export still work. The README explains how to run and build the macOS app and the web build.

**Blocked by:** 03 (Open and Download), 04 (Legacy import from files), 05 (See and restore Snapshots), 08 (AI in the macOS app)

**Status:** ready-for-agent

Phase: 1 (macOS + Web), last ticket.

- [ ] No Python remains in the project; package scripts no longer call it
- [ ] Startup chooses native inside the app and browser storage otherwise; the local-server implementation is gone
- [ ] `npm run verify`, the Platform contract suite, the Rust tests and the e2e suites (against the web build) pass
- [ ] Legacy import and legacy Export still work
- [ ] README covers: running the web build locally, building and installing the macOS app, choosing a Map folder, AI settings
- [ ] ADR 0004 and the glossary still match what was built
