# 01: Schema migrations and row-level security

**What to build:** The 17 tables from `docs/PLAN-cloud-storage.md` as Supabase migrations in `supabase/migrations/`, with the constraints that mirror `validate()` and row-level security on every table. A local Supabase (Docker) runs them for tests.

**Blocked by:** none

**Status:** done

- [x] `supabase/config.toml` and migrations; `supabase start` and `supabase db reset` work locally
- [x] Every field of `app/src/lib/schema.js` has a column (checked against `data/*.json`); `members.email` and `role` optional
- [x] Composite keys `(map_id, id)`; foreign keys within a map; check constraints listed in the plan
- [x] Row-level security on every table: own maps only, `aal2` required; `anon` has no grants
- [x] Helpers in a schema not exposed by the API
- [x] A node test applies the migrations to the local Supabase and fails if any `public` table lacks row-level security or a policy
