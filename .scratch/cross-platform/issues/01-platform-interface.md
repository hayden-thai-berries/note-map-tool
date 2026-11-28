# 01: Platform interface (behaviour unchanged)

**What to build:** Every storage and AI call in the app goes through one Platform object, chosen once at startup. Its only implementation for now talks to today's local server, so the app looks and behaves exactly as before. This is the prefactor that makes every later ticket a new implementation rather than a rewrite.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

Phase: 1 (macOS + Web). Spec: `.scratch/cross-platform/spec.md`, ADR 0004.

- [ ] A Platform object with `storage` (listMaps, load → data + Base hash, save with Base hash and refusal, create, force overwrite) and `ai` (status, send) parts
- [ ] The local-server implementation covers everything the app does with the server today, including the legacy-file reads used by the import
- [ ] No view or library module calls the network for storage or AI directly; only the Platform implementation does
- [ ] The Platform is picked once at startup and reachable by every view that needs it
- [ ] `npm run verify` and `npm run e2e` pass unchanged
