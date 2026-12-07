# 10: Windows app and CI

**What to build:** The Tauri app built and tested on Windows (this replaces cross-platform ticket 11).

**Blocked by:** 07

**Status:** in-progress (blocked on the committed `maps/demo.flows.md`, see the end)

- [x] `.github/workflows/windows.yml` on `windows-latest`: `npm run verify` and the Tauri build (an `.msi` / NSIS bundle as an artifact)
- [x] The folder commands handle Windows paths and the atomic rename on NTFS (replace an existing file)
- [x] The AI key goes to Windows Credential Manager (`keyring` `windows-native`)
- [x] README: how to install the unsigned build on a work PC, and what to do if it is blocked

## Built

- `.github/workflows/windows.yml` (windows-latest; push to `feat/**` and `main`, pull requests, manual): `npm ci` (root and `app/`), `npm run verify`, `tauri build --bundles nsis`, installer uploaded as artifact `sheets-map-windows-installer`. No secrets. `npm run app:win` builds the same installer locally.
- Windows run, minus the records check: node tests and `cargo test` (incl. the atomic replace over an existing file) pass; the NSIS build passes (about 5 minutes with a cold cargo cache).
- Folder commands also refuse Windows device names (`CON`, `NUL`, `COM1`...) and names ending in a dot; tests cover `backups\..\..\x`, `C:\x`, `C:x`, `\\server\x`, `\\?\C:\x`.
- `ai_key_store_label` (from `std::env::consts::OS`) gives "macOS Keychain" / "Windows Credential Manager"; the AI settings and the startup notice use it.

## Left

- [ ] CI is red only on `node scripts/verify-records.mjs`: the committed `maps/demo.flows.md` loses one line on the round trip (`2. Finance | Sign off quotes over $10k ...`), on macOS too. A fixed copy sits uncommitted in the working tree; commit it, then re-run CI and set Status to done.
- [ ] On a real Windows PC: install the unsigned build, pick a Data folder, make a map, relaunch, save an AI key and Test.
