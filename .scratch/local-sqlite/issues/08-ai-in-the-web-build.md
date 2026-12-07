# 08: AI in the web build

**What to build:** AI in `platform/browser.js` (or the new web Platform): the key in browser storage for the origin, the provider called with `fetch`, the same `status`, `test`, `send`, `settings`, `configure`, `remove` as the native Platform.

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] Providers and allowed models from one shared list (the one `src-tauri/src/ai.rs` uses, or a JSON both read)
- [ ] `status` and `settings` never contain the key; only its last 4 characters
- [ ] Errors never contain the key (same rule as `ai.rs`'s `scrub`)
- [ ] Token cap as in the native core
- [ ] The key is never written to the Data folder (a test saves, flushes, and searches the bytes for the key)
- [ ] e2e `e2e-ai-setup.mjs` runs against the web Platform with a fake provider
