# 04: Schema version and opening a copied .db

**What to build:** Handling of the schema version when the folder opens, and `openCopy(bytes)` on the Data folder to replace this machine's database with a file copied from another machine.

**Blocked by:** 03

**Status:** ready-for-agent

**Tests (already written):** `scripts/test-store-versions.mjs`. When it passes, add it to `npm run verify`.

- [ ] A file with an older `user_version`: copied to `backups/pre-migrate-v<old>-<stamp>.db`, then migrated, then usable
- [ ] A file with a newer `user_version`: opens read-only (`readOnly: true`); every save is refused with a message containing "newer"
- [ ] `openCopy` refuses bytes that are not SQLite or have the wrong `application_id` ("not a Sheets Map database") and changes nothing
- [ ] `openCopy` copies the current file to `backups/pre-import-<stamp>.db`, writes the new file, and the folder now lists the copied file's maps
- [ ] An older copied file is migrated as above
