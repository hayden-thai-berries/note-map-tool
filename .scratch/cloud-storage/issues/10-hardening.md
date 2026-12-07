# 10: Hardening

**What to build:** Checks that keep the security model from slipping as the schema grows.

**Blocked by:** 05, 08

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] `verify` fails if any `public` table lacks row-level security or a policy (from 01, kept as a standing check)
- [ ] Tests as `anon`, as a second user and as an `aal1` session each read 0 rows from every table and cannot read Vault
- [ ] `verify` fails if a service-role key or a JWT secret appears in the repo or in `app/dist`
- [ ] `ai` refuses any user id other than the owner's
- [ ] Public sign-up off is asserted in `supabase/config.toml`
