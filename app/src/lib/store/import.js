/* Importing existing maps (ticket 06, ADR 0006): old browser storage and Data files go into a store without ever overwriting.
 * importMaps(storage, [{ name, data }]) -> { imported: [name], skipped: [name], renamed: [{ from, to }], failed: [{ name, error }] }
 *   - the name and every id are kept;
 *   - the same content already there (canonical-equal) is skipped, so repeating an import is safe;
 *   - different content under a taken name comes in as <name>-imported, then -imported-2 and so on;
 *   - a source that does not pass the store's checks is reported by name and the others still come in. Sources are never changed. */
import { canonical } from './canonical.js';

const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export async function importMaps(storage, sources) {
  const out = { imported: [], skipped: [], renamed: [], failed: [] };
  for (const { name, data } of sources) {
    try {
      let to = name, n = 1, done = false;
      while (!done) {
        const have = await storage.load(to);
        if (have && same(have.data, data)) { out.skipped.push(name); break; }
        if (!have) {
          const r = await storage.create(to, structuredClone(data));
          if (r.conflict) continue;                       // taken a moment ago: try the next name
          if (to === name) out.imported.push(name); else out.renamed.push({ from: name, to });
          break;
        }
        n++; to = `${name}-imported${n > 2 ? '-' + (n - 1) : ''}`;
      }
    } catch (e) { out.failed.push({ name, error: e.message || String(e) }); }
  }
  return out;
}
