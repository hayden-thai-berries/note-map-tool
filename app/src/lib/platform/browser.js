/* The old browser storage (IndexedDB, before ADR 0006): kept only as a read-only source for importing maps into the Data folder.
 * Nothing here writes. */

function idbBackend(dbName = 'sheets-map') {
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
  return { get: (s, k) => run(s, 'readonly', (o) => o.get(k)), keys: (s) => run(s, 'readonly', (o) => o.getAllKeys()) };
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
