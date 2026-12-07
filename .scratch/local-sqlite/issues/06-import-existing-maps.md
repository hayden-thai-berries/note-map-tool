# 06: Import existing maps

**What to build:** On first run with an empty Data folder, an "Import existing maps" offer. Sources: the old browser storage (IndexedDB used by `platform/browser.js`) and Data files (`.json`) the person picks. Also "Open a copied database…" (ticket 04's `openCopy`) in the same screen and in the menu.

**Blocked by:** 04, 05

**Status:** ready-for-agent

**Tests (already written):** `scripts/test-store-import.mjs` (the pure part: `importMaps(storage, [{ name, data }])` in `app/src/lib/store/import.js`). When it passes, add it to `npm run verify`.

- [ ] Every map keeps its name and every id; the result is `canonical`-equal to the source
- [ ] Sources are never changed
- [ ] Repeating the import is safe: a map that already exists with the same content is skipped; one that differs is imported as `<name>-imported` (never overwritten)
- [ ] A source that fails `validate()` is reported by name and the others are still imported
- [ ] Legacy three-file maps still go through the existing `import-legacy` path first
