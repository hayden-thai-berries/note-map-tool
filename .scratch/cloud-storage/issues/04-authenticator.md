# 04: Authenticator-app second step

**What to build:** After the email code, the user enters a 6-digit code from an authenticator app (TOTP). The first time, the app shows a QR code to link one. Row-level security and the `ai` function refuse a session that has not reached `aal2`.

**Blocked by:** 03

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] Enrol: QR code and a manual key; confirm with a first code
- [ ] Every new sign-in asks for the authenticator code after the email code
- [ ] A session at `aal1` reads 0 rows from every table (test)
- [ ] A lost-authenticator note in the README (reset from the Supabase dashboard)
