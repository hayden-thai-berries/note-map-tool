// Shared by the local store tests (scripts/test-store-*.mjs, ADR 0006). Written before the code: the modules imported here
// are built in tickets 01-06 of .scratch/local-sqlite. Every test owns its fakes (folder, clock) so it can count writes.
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const root = path.join(import.meta.dirname, '../..');
export const lib = (f) => import(pathToFileURL(path.join(root, 'app/src/lib', f)).href);
export const dataDir = path.join(root, 'data');

/* node:sqlite driver (ticket 01): open(bytes | null) -> { exec, all, run, bytes, close } */
export const { openNode } = await import(pathToFileURL(path.join(import.meta.dirname, 'node-sqlite-driver.mjs')).href);

/* a fresh, migrated, empty database and the store on it */
export async function freshStore() {
  const { migrate } = await lib('store/migrations.js');
  const db = openNode(null); migrate(db);
  // store.js arrives in ticket 02; until then tests that only need the database still work
  const { openStore } = await lib('store/store.js').catch((e) => { if (e.code === 'ERR_MODULE_NOT_FOUND') return {}; throw e; });
  return { db, st: openStore ? openStore(db) : null };
}

/* how many rows this connection has inserted, updated or deleted so far */
export const changes = (db) => db.all('select total_changes() as n')[0].n;

/* every Data file in data/ (only demo.json is committed; the others exist on the owner's machine) */
export const dataFiles = () => fs.readdirSync(dataDir).filter((f) => f.endsWith('.json'))
  .map((f) => ({ file: f, data: JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')) }));

/* A Data folder in memory that implements the folder interface and records every write.
 * `modified` moves forward on every write, like a real file's last-modified time. */
export function memoryFolder(initial = {}) {
  const files = new Map(Object.entries(initial)), times = new Map(), writes = [];
  let tick = 1_000, failNext = false;
  for (const k of files.keys()) times.set(k, tick++);
  return {
    files, writes,
    failNextWrite() { failNext = true; },
    /* something outside the app changes a file (another tab, the other app, a copy from the other machine) */
    touchFromOutside(p, bytes) { files.set(p, bytes ?? files.get(p)); times.set(p, tick++); },
    async read(p) { return files.has(p) ? new Uint8Array(files.get(p)) : null; },
    async write(p, bytes) {
      if (failNext) { failNext = false; throw new Error('disk full'); }   // an atomic write that failed leaves the old file
      files.set(p, new Uint8Array(bytes)); times.set(p, tick++); writes.push(p);
    },
    async list(dir) { const pre = dir ? dir.replace(/\/?$/, '/') : ''; return [...files.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/')).map((k) => k.slice(pre.length)).sort(); },
    async remove(p) { files.delete(p); times.delete(p); },
    async modified(p) { return times.get(p) ?? null; },
  };
}

/* a clock the test moves by hand */
export function fakeClock(start = Date.UTC(2026, 11, 7, 9, 0, 0)) {
  let t = start;
  return { now: () => t, advance(min) { t += min * 60_000; } };
}

/* open a Data folder with autoFlush off, so the test decides when the file is written */
export async function openFolder(folder, clock, extra = {}) {
  const { dataFolder } = await lib('store/folder.js');
  return dataFolder({ folder, openDriver: openNode, now: clock.now, autoFlush: false, ...extra });
}

export const DB = 'sheets-map.db';
export const snapshotsIn = (folder) => [...folder.files.keys()].filter((k) => k.startsWith('backups/') && !k.startsWith('backups/pre-')).sort();
