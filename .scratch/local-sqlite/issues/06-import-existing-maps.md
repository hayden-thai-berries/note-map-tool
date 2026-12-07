# 06: Import existing maps

**What to build:** On first run with an empty Data folder, an "Import existing maps" offer. Sources: the old browser storage (IndexedDB used by `platform/browser.js`) and Data files (`.json`) the person picks. Also "Open a copied database…" (ticket 04's `openCopy`) in the same screen and in the menu.

**Blocked by:** 04, 05

**Status:** done

**Tests (already written):** `scripts/test-store-import.mjs` (the pure part: `importMaps(storage, [{ name, data }])` in `app/src/lib/store/import.js`). When it passes, add it to `npm run verify`.

- [x] Every map keeps its name and every id; the result is `canonical`-equal to the source
- [x] Sources are never changed
- [x] Repeating the import is safe: a map that already exists with the same content is skipped; one that differs is imported as `<name>-imported` (never overwritten)
- [x] A source that fails `validate()` is reported by name and the others are still imported
- [x] Legacy three-file maps still go through the existing `import-legacy` path first

## Notes

- `importMaps` is `app/src/lib/store/import.js`. A name that exists with different content becomes `<name>-imported`, then `-imported-2`; a repeat of the same import is skipped at each step.
- The web Platform exposes `readOldStorage()` (read-only: it never opens a database that does not exist), `importMaps(sources)` and `openCopy(bytes)`. UI: `ImportExisting` and `useOpenCopy` in `components/FileImport.jsx`; "Import existing maps" and "Open a copied database…" on the empty screen, and the latter in the map menu with a confirm.
- Data files go through `upgrade()` and `validate()` first, so an older file comes in upgraded and a bad one is listed as failed with the reason.
- Not verified: "Open a copied database…" end to end in a browser (the store side is covered by `test-store-versions.mjs`).
