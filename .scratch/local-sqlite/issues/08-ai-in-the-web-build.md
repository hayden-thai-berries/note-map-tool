# 08: AI in the web build

**What to build:** AI in `platform/browser.js` (or the new web Platform): the key in browser storage for the origin, the provider called with `fetch`, the same `status`, `test`, `send`, `settings`, `configure`, `remove` as the native Platform.

**Blocked by:** 05

**Status:** done

- [x] Providers and allowed models from one shared list (the one `src-tauri/src/ai.rs` uses, or a JSON both read)
- [x] `status` and `settings` never contain the key; only its last 4 characters
- [x] Errors never contain the key (same rule as `ai.rs`'s `scrub`)
- [x] Token cap as in the native core
- [x] The key is never written to the Data folder (a test saves, flushes, and searches the bytes for the key)
- [x] e2e `e2e-web-ai.mjs` runs the AI settings against the real web Platform with a fake provider (CDP Fetch interception)
