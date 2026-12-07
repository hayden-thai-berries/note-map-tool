/* The part of a Platform that is the same wherever the Data folder lives (web.js in a browser, native.js in the desktop app):
 * the storage contract, importing, and what a clash with a changed file means. `getData()` gives the open dataFolder (or null);
 * `writable()` throws when this window may not edit (web: a second tab). */
import { importMaps } from '../store/import.js';

export function dataApi({ getData, writable = () => {} }) {
  let clashed = false;
  const need = () => { const d = getData(); if (!d) throw new Error('NO_FOLDER'); return d; };
  /* write the database now; a file that changed under us is a conflict for the person to settle (ADR 0002) */
  async function persist(r, force) {
    if (!r || !r.ok) return r;
    const f = await need().flush({ overwrite: !!force });
    /* `clash` tells the UI which kind of conflict this is; a create or a restore has no edit to keep, only the choice to make */
    if (f.clash) { clashed = true; return { conflict: true, clash: true }; }
    clashed = false; return r;
  }
  const withSave = (fn) => async (...a) => { const d = need(); writable(); return persist(await fn(d)(...a), false); };

  const storage = {
    listMaps: async () => need().listMaps(),
    async load(name) { const d = need(); if (clashed) { await d.reload(); clashed = false; } return d.load(name); },
    async loadLegacy() { throw new Error('Old-format files can only be imported from files you open.'); },
    async save(name, obj, base, { force = false, snapshot = false } = {}) { const d = need(); writable(); return persist(await d.save(name, obj, base, { force, snapshot }), force); },
    /* settle a { clash } from create or restore: keep what is in memory (Overwrite) or take the file as it is now (Reload) */
    async resolveClash(choice) {
      const d = need(); writable();
      if (choice === 'overwrite') { const f = await d.flush({ overwrite: true }); if (f.clash) throw new Error('The Data file changed again. Try once more.'); } else await d.reload();
      clashed = false;
    },
    create: withSave((d) => d.create),
    listSnapshots: async (name) => need().listSnapshots(name),
    readSnapshot: async (name, id) => need().readSnapshot(name, id),
    restore: withSave((d) => d.restore),
  };

  /* bringing maps in (ticket 06); the caller adds readOldStorage */
  const importing = {
    async importMaps(sources) {
      const d = need(); writable();
      const r = await importMaps(d, sources), f = await d.flush();
      if (f.clash) { clashed = true; r.clash = true; }
      return r;
    },
    /* replace this machine's maps with a copied sheets-map.db (a backup of the current one is taken first) */
    async openCopy(bytes) { const d = need(); writable(); const r = await d.openCopy(bytes); clashed = false; return r; },
  };

  return { storage, importing, lastBackup: async () => (getData() ? getData().lastBackup() : null), forgetClash: () => { clashed = false; } };
}
