# 10: Windows app and CI

**What to build:** The Tauri app built and tested on Windows (this replaces cross-platform ticket 11).

**Blocked by:** 07

**Status:** done (CI green; hand checks on a real Windows PC listed at the end)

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

- [x] CI green: the owner's fix to `maps/demo.flows.md` was committed (269fdca); run https://github.com/hththai/note-map-tool/actions/runs/47804434112 passed verify, the NSIS build and the upload
- [ ] On a real Windows PC: install the unsigned build, pick a Data folder, make a map, relaunch, save an AI key and Test.

## Hand checks on a real Windows PC (owner)

- [ ] Install the unsigned build (SmartScreen: More info, Run anyway)
- [ ] Pick a Data folder, make a map, quit, relaunch: the map is there
- [ ] Save an AI key, press Test; the key shows in Windows Credential Manager
- [ ] A `sheets-map.db` from the web build opens in the app
