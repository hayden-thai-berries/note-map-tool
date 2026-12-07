# 11: Deploy the web build to Vercel

**What to build:** The static SPA deployed to Vercel with the Supabase URL and public key as build variables and a strict Content-Security-Policy.

**Blocked by:** 10

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] `vercel.json` with the CSP header: scripts from own origin only, connections only to the Supabase URL
- [ ] An e2e check that the header is present on the deployed page
- [ ] SPA routes fall back to `index.html`
- [ ] README: connect the repo, set the two variables, Hobby is non-commercial (Pro if this is work use)
