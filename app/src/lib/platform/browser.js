/* The Platform that keeps maps in the browser (IndexedDB): no server, no install. Same promises as the server:
 * a Snapshot before every save (newest 20), a save refused when the Data file changed since it was loaded.
 * `backend` is a tiny key-value store so the contract tests can run it without a browser. */
import { KEEP_SNAPSHOTS, dataText, isDataFile, sha256, stamp, validName, restore, snapshotTime } from './common.js';

const bad = (name) => { if (!validName(name)) throw new Error(`"${name}" is not a valid map name.`); };

export function memoryBackend() {
  const m = { data: new Map(), history: new Map() };
  return {
    get: async (s, k) => m[s].get(k), put: async (s, k, v) => void m[s].set(k, v), del: async (s, k) => void m[s].delete(k),
    keys: async (s) => [...m[s].keys()],
  };
}

export function idbBackend(dbName = 'sheets-map') {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('data'); r.result.createObjectStore('history'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  let db; const get = async () => (db ||= await open());
  const run = async (store, mode, fn) => {
    const d = await get();
    return new Promise((res, rej) => { const t = d.transaction(store, mode), req = fn(t.objectStore(store)); t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  };
  return {
    get: (s, k) => run(s, 'readonly', (o) => o.get(k)), put: (s, k, v) => run(s, 'readwrite', (o) => o.put(v, k)),
    del: (s, k) => run(s, 'readwrite', (o) => o.delete(k)), keys: (s) => run(s, 'readonly', (o) => o.getAllKeys()),
  };
}

/* Every map in the old browser storage, read-only: nothing is created or written (a database that does not exist is not opened,
 * because opening would create it). A map whose text cannot be read comes back with data: null so the import reports it. */
export async function readOldStorage(dbName = 'sheets-map') {
  if (typeof indexedDB === 'undefined' || !indexedDB.databases) return [];
  if (!(await indexedDB.databases()).some((d) => d.name === dbName)) return [];
  const backend = idbBackend(dbName), out = [];
  for (const name of (await backend.keys('data')).filter((n) => !n.startsWith('.')).sort()) {
    const c = await backend.get('data', name);
    let data = null; try { data = JSON.parse(c.text); } catch { /* reported as a failed import */ }
    out.push({ name, data });
  }
  return out;
}

export function browserPlatform(backend = idbBackend()) {
  const snapKeys = async (name) => (await backend.keys('history')).filter((k) => k.startsWith(name + '/')).sort();
  async function write(name, data, baseHash, { force = false } = {}) {
    bad(name);
    if (!isDataFile(data)) throw new Error('That is not a map data file.');
    const cur = await backend.get('data', name);
    if (baseHash == null && cur) return { conflict: true };
    if (cur && baseHash && !force && baseHash !== cur.hash) return { conflict: true };
    const text = dataText(data), hash = await sha256(text);
    if (cur) {
      const keys = await snapKeys(name);
      let id = stamp();
      /* same millisecond: count up from the newest id already used, so a new Snapshot always sorts last, even after older ones were pruned */
      const newest = keys.length ? keys[keys.length - 1].slice(name.length + 1) : '';
      if (newest.slice(0, -6) === id.slice(0, -6)) id = id.slice(0, -6) + String(+newest.slice(-6) + 1).padStart(6, '0');
      else if (newest >= id) id = newest.slice(0, -6) + String(+newest.slice(-6) + 1).padStart(6, '0');
      await backend.put('history', `${name}/${id}`, cur.text);
      for (const old of keys.concat(`${name}/${id}`).sort().slice(0, -KEEP_SNAPSHOTS)) await backend.del('history', old);
    }
    await backend.put('data', name, { text, hash });
    return { ok: true, hash };
  }
  const storage = {
    async listMaps() { return (await backend.keys('data')).filter((n) => !n.startsWith('.')).sort().map((name) => ({ name, hasData: true })); },
    async load(name) { bad(name); const c = await backend.get('data', name); return c ? { data: JSON.parse(c.text), hash: c.hash } : null; },
    async loadLegacy() { throw new Error('Old-format files can only be imported from files you open.'); },
    save: write,
    create: (name, data) => write(name, data, null),
    /* Snapshots, newest first: [{ id, time }] */
    async listSnapshots(name) { bad(name); return (await snapKeys(name)).reverse().map((k) => { const id = k.slice(name.length + 1); return { id, time: snapshotTime(id) }; }); },
    async readSnapshot(name, id) { bad(name); const t = await backend.get('history', `${name}/${id}`); return t ? JSON.parse(t) : null; },
  };
  storage.restore = (name, id, baseHash) => restore(storage, name, id, baseHash);
  const off = 'AI is not available in the web version. It works in the Mac app, where the key is kept in the keychain.';
  const ai = {
    status: async () => ({ on: false, provider: null, label: null, unavailable: true, problem: off }),
    test: async () => ({ ok: false, error: off }),
    send: async () => ({ ok: false, error: off }),
  };
  return { name: 'browser', storage, ai };
}
