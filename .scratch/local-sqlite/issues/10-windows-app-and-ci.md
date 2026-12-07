# 10: Windows app and CI

**What to build:** The Tauri app built and tested on Windows (this replaces cross-platform ticket 11).

**Blocked by:** 07

**Status:** ready-for-agent

- [ ] `.github/workflows/windows.yml` on `windows-latest`: `npm run verify` and the Tauri build (an `.msi` / NSIS bundle as an artifact)
- [ ] The folder commands handle Windows paths and the atomic rename on NTFS (replace an existing file)
- [ ] The AI key goes to Windows Credential Manager (`keyring` `windows-native`)
- [ ] README: how to install the unsigned build on a work PC, and what to do if it is blocked
