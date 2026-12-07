# 11: Docs and glossary

**What to build:** Docs for the new storage.

**Blocked by:** 08, 09

**Status:** done

- [x] README: run locally (`npm run serve`, port 4173 and why it must not change), pick a Data folder, Edge or Chrome only, copy `sheets-map.db` to move machines, where backups are
- [x] `GLOSSARY.md`: **Data folder**, **Database file** (`sheets-map.db`), **Snapshot** updated (a dated copy of the Database file); _Avoid_ "Map folder" for the new meaning
- [x] `docs/HANDOFF.md` and `docs/PLAN-cross-platform.md` point at ADR 0006
- [x] `docs/PLAN-local-sqlite.md` Status updated

## Notes

- Written by the designer (Opus), not an agent, because the glossary wording is a design decision.
- The owner's own "Map folder" entry was committed first (24c0fa1); it is now folded into **Data folder** as the term it replaced.
