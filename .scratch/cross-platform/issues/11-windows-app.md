# 11: Windows app

**What to build:** A Windows installer for the same app, built by a CI job (development is on a Mac). The user picks a Map folder as on macOS, and the AI key lives in Windows Credential Manager.

**Blocked by:** 09 (Remove the local server and the legacy page)

**Status:** ready-for-agent

Phase: 2 (later).

- [ ] A CI job on Windows builds an installer and runs the Rust tests and the e2e suites there
- [ ] Map folder picking, saving, Snapshots and path refusal behave as on macOS, including Windows paths and long file names
- [ ] The AI key is stored in Windows Credential Manager; AI settings and Test work
- [ ] README covers installing on Windows
