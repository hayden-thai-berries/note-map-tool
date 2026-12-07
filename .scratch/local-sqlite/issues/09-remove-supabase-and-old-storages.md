# 09: Remove Supabase and the old storages

**What to build:** Delete what ADR 0006 replaced.

**Blocked by:** 06, 07

**Status:** ready-for-agent

- [ ] Remove `app/src/lib/platform/cloud.js`, `app/src/lib/cloud/` (re-exports), `supabase/`, `scripts/lib/cloud-session.mjs`, `scripts/test-db-schema.mjs`, the cloud cases in `scripts/test-platform.mjs`
- [ ] Remove the `pg` and `otpauth` dev dependencies and `supabase-js` if present
- [ ] Browser-storage map storage kept only as an import source (read-only); its write path removed
- [ ] `.scratch/cloud-storage/issues/03..11`: `Status: wontfix`, with a one-line pointer to ADR 0006
- [ ] `npm run verify` and `npm run e2e` pass; nothing imports the removed files
