# 08: AI settings, Vault and the ai Edge Function

**What to build:** AI on every platform through Supabase Edge Functions. `ai-settings` stores one key per provider (Claude, DeepSeek) in Vault, write-only, and the active provider and model in `ai_settings`. `ai` checks the session, adds the key and calls the provider. AI settings in the app: choose provider, paste or replace a key, delete a key, Test.

**Blocked by:** 04

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

ADR 0003 and its update.

- [ ] One `ai-providers.json` (base URL, header style, allowed models, default model: `deepseek-flash`, `claude-sonnet-5-5`); a test fails if the Rust copy and the function disagree, until ticket 09 removes the Rust copy
- [ ] `ai` accepts only the owner's `aal2` session, only listed models, caps `max_tokens` and request size, and never reads map tables
- [ ] Keys never come back: AI settings show only provider and last 4 characters
- [ ] The panel still names the provider before anything is sent
- [ ] Tests use a fake provider; no key or network needed
