# 03: Sign in with an emailed code

**What to build:** A sign-in screen: type email, receive a 6-digit code, type it. No redirects or deep links, so it works the same on web, Mac, Windows and iPad. Each device stays signed in until Sign out.

**Blocked by:** 01

**Status:** wontfix

Superseded by ADR 0006 (local SQLite in a Data folder).

- [ ] Supabase Auth email OTP; public sign-up off in `config.toml`; an unknown email gets the same message as a known one
- [ ] Session kept and refreshed on every platform; Sign out clears it
- [ ] Signed out, the app still opens the local copy; cloud features and AI say "Sign in"
- [ ] e2e against the local Supabase (Inbucket mail catcher reads the code)
