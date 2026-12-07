/* The Data folder (ADR 0006): one SQLite file, sheets-map.db, kept in memory and written whole by flush().
 * `folder` is { read, write, list, remove, modified } (paths relative to the folder, bytes are Uint8Array).
 * `openDriver(bytes | null)` gives { exec, all, run, bytes, close }. Browser-safe: no Node imports. */
import { openStore } from './store.js';
import { MIGRATIONS, SHEETS_MAP_APP_ID, migrate } from './migrations.js';
import { KEEP_SNAPSHOTS, restore, snapshotTime, stamp } from '../platform/common.js';

const DB = 'sheets-map.db', BACKUPS = 'backups', SNAPSHOT_EVERY = 10 * 60_000;
const MAGIC = 'SQLite format 3\0';
const SNAP = /^(\d{8}T\d+)Z\.db$/;
const NEWER = 'This database was made by a newer version of Sheets Map, so it is open read-only. Update the app to change it.';

export async function dataFolder({ folder, openDriver, now = Date.now, autoFlush = true, flushDelay = 1000, migrations = MIGRATIONS }) {
  let driver = null, store = null, dirty = false, readOnly = false, seen = null, lastSnap = null, wantSnap = false, timer = null, queue = Promise.resolve();

  const names = async () => (await folder.list(BACKUPS)).filter((f) => SNAP.test(f)).sort();
  const free = async (prefix, ms) => {            // a backup name nobody has used yet
    for (let t = ms; ; t++) { const p = `${BACKUPS}/${prefix}${stamp(t)}Z.db`; if ((await folder.modified(p)) == null) return p; }
  };
  const version = (d) => d.all('PRAGMA user_version')[0].user_version;

  /* make `bytes` the in-memory database and apply the version rules */
  async function adopt(bytes) {
    if (driver) driver.close();
    driver = await openDriver(bytes); readOnly = false;
    if (bytes) {
      const v = version(driver);
      if (v > migrations.length) readOnly = true;
      else if (v < migrations.length) {
        await folder.write(await free(`pre-migrate-v${v}-`, now()), bytes);
        migrate(driver, migrations); dirty = true;
      }
    } else migrate(driver, migrations);
    store = openStore(driver);
  }

  async function open() {
    const bytes = await folder.read(DB);
    await adopt(bytes); seen = await folder.modified(DB);
  }

  function schedule() {
    if (!autoFlush) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; api.flush().catch(() => { /* stays dirty; the next flush tries again */ }); }, flushDelay);
  }
  /* a save that is forced or marked { snapshot: true } makes the next flush take a Snapshot, even inside the 10 minutes */
  const guard = (fn, last) => async (...a) => {
    if (readOnly) throw new Error(NEWER);
    const r = await fn(...a);
    if (r && r.ok && !r.unchanged) { dirty = true; if (last && (a[last]?.force || a[last]?.snapshot)) wantSnap = true; schedule(); }
    return r;
  };

  async function doFlush({ overwrite = false } = {}) {
    if (readOnly || !dirty) return { ok: true, wrote: false };
    if (!overwrite && (await folder.modified(DB)) !== seen) return { clash: true };
    const prev = await folder.read(DB);
    if (prev && (overwrite || wantSnap || lastSnap == null || now() - lastSnap >= SNAPSHOT_EVERY)) {
      await folder.write(await free('', now()), prev); lastSnap = now(); wantSnap = false;
      const all = await names();
      for (const old of all.slice(0, Math.max(0, all.length - KEEP_SNAPSHOTS))) await folder.remove(`${BACKUPS}/${old}`);
    }
    await folder.write(DB, driver.bytes());
    seen = await folder.modified(DB); dirty = false;
    return { ok: true, wrote: true };
  }

  async function snapshotStore(id) {
    if (!/^\d{8}T\d+$/.test(id)) return null;
    const bytes = await folder.read(`${BACKUPS}/${id}Z.db`);
    if (!bytes) return null;
    try { const d = await openDriver(bytes); return { d, st: openStore(d) }; } catch { return null; }
  }

  const api = {
    get readOnly() { return readOnly; },
    listMaps: () => store.listMaps(),
    load: (name) => store.load(name),
    save: guard((...a) => store.save(...a), 3),
    create: guard((...a) => store.create(...a)),

    async listSnapshots(name) {
      const out = [];
      for (const f of (await names()).reverse()) {
        const id = SNAP.exec(f)[1], s = await snapshotStore(id);
        if (!s) continue;
        try { if (s.d.all('SELECT 1 FROM maps WHERE id = ?', [name]).length) out.push({ id, time: snapshotTime(id) }); }
        catch { /* not a readable database */ } finally { s.d.close(); }
      }
      return out;
    },
    async readSnapshot(name, id) {
      const s = await snapshotStore(id);
      if (!s) return null;
      try { return (await s.st.load(name))?.data ?? null; } catch { return null; } finally { s.d.close(); }
    },
    restore: (name, id, baseHash) => restore(api, name, id, baseHash),

    flush(opts) { const r = queue.then(() => doFlush(opts)); queue = r.catch(() => {}); return r; },
    async reload() { clearTimeout(timer); dirty = false; wantSnap = false; await adopt(await folder.read(DB)); seen = await folder.modified(DB); },
    async lastBackup() { const n = (await names()).pop(); return n ? snapshotTime(SNAP.exec(n)[1]) : null; },
    async close() { clearTimeout(timer); timer = null; await queue; if (driver) driver.close(); driver = null; },

    async openCopy(bytes) {
      const head = new TextDecoder('latin1').decode(bytes.subarray(0, MAGIC.length));
      const bad = () => new Error('That is not a Sheets Map database.');
      if (head !== MAGIC) throw bad();
      let probe;
      try { probe = await openDriver(bytes); if (probe.all('PRAGMA application_id')[0].application_id !== SHEETS_MAP_APP_ID) throw bad(); }
      catch { throw bad(); } finally { if (probe) probe.close(); }
      clearTimeout(timer);
      const mine = await folder.read(DB);
      if (mine) await folder.write(await free('pre-import-', now()), mine);
      await folder.write(DB, bytes);
      dirty = false; await adopt(new Uint8Array(bytes)); seen = await folder.modified(DB);
      return { ok: true };
    },
  };
  await open();
  return api;
}
