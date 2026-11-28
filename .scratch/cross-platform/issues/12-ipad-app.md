# 12: iPad app

**What to build:** The app installs on the user's iPad, signed with their Apple Developer account (TestFlight or ad hoc). The Map folder is the app's own Documents folder, visible in the Files app. The AI key lives in the iPad keychain. A full edit session works: map, tickets, and a flow with arrows, saved and reopened.

**Blocked by:** 10 (Touch-friendly UI)

**Status:** ready-for-agent

Phase: 2 (later). Needs an Apple Developer account.

- [ ] An iPadOS build of the Tauri app installs and opens offline
- [ ] The Map folder is the app's Documents folder and appears in Files under the app's name; Data files copied in there are listed
- [ ] Saving, Snapshots and Base hash refusal behave as on macOS
- [ ] The AI key is stored in the iPad keychain; AI settings and Test work
- [ ] A manual touch session (map edit, ticket move, flow with arrows, save, reopen) passes on a real iPad
- [ ] If Tauri's iOS support blocks progress, the problem is recorded in a new ADR before the shell is changed
