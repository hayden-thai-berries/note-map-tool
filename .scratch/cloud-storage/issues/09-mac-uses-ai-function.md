# 09: Mac app uses the ai function; keychain AI removed

**What to build:** The Mac app (and later Windows and iPad) calls the `ai` Edge Function like the web. The keychain AI path in `src-tauri/src/ai.rs` and its commands and tests are removed. Signed out, AI is off.

**Blocked by:** 08

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] `ai.status` / `ai.send` native commands removed; the page uses the same AI client on every platform
- [ ] No keychain read or write for AI remains; `cargo test` passes
- [ ] README: paste your key once into AI settings; the old keychain key is not migrated
