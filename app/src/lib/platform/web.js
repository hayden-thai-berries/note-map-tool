/* The web Platform (ADR 0006): maps live in one SQLite file, sheets-map.db, in a Data folder the person picks (File System Access
 * API; Edge and Chrome). The database is held in memory (sqlite-wasm) and written whole after every save.
 * The folder handle is kept in IndexedDB; a new visit needs one click to renew permission (requestPermission wants a user gesture).
 * The first tab takes the Web Lock `sheets-map-editor`; other tabs are read-only. AI is off here (ticket 08 changes that).
 * TEST ONLY: window.__sheetsMapTestDirectory = true makes the Data folder the browser's private OPFS root instead of the picker. */
import { dataFolder } from '../store/folder.js';
import { fsaFolder } from '../store/folders/fsa.js';
import { browserPlatform, memoryBackend } from './browser.js';

const HANDLE_DB = 'sheets-map-folder', LOCK = 'sheets-map-editor';
const READ_ONLY_TAB = 'This map is open for editing in another tab or window, so this one is read-only. Close the other one to edit here.';

function handleStore() {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open(HANDLE_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const run = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('h', mode), q = fn(t.objectStore('h')); t.oncomplete = () => { d.close(); res(q?.result); }; t.onerror = () => rej(t.error); }); };
  return { get: () => run('readonly', (o) => o.get('folder')).catch(() => null), put: (h) => run('readwrite', (o) => o.put(h, 'folder')) };
}

export const canPickFolder = () => !!globalThis.__sheetsMapTestDirectory || typeof globalThis.showDirectoryPicker === 'function';

export async function webPlatform() {
  const test = !!globalThis.__sheetsMapTestDirectory, handles = handleStore();
  const unsupported = !canPickFolder();
  let data = null, handle = null, folderState = 'none', editor = true, clashed = false;

  if (!unsupported) {
    /* take the editor lock and hold it for the life of the tab; a tab that does not get it is read-only */
    editor = await new Promise((res) => {
      if (!navigator.locks) return res(true);
      navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => { res(!!lock); return lock ? new Promise(() => {}) : undefined; });
    });
    try { navigator.storage?.persist?.(); } catch { /* a hint only */ }
  }

  async function openFolder(h) {
    const { wasmDriver } = await import('../store/drivers/wasm.js');
    data = await dataFolder({ folder: fsaFolder(h), openDriver: await wasmDriver(), autoFlush: true });
    handle = h; folderState = 'ready';
  }

  async function start() {
    if (unsupported) return;
    if (test) return openFolder(await navigator.storage.getDirectory());
    const saved = await handles.get();
    if (!saved) return;
    handle = saved;
    const p = await saved.queryPermission({ mode: 'readwrite' });
    if (p === 'granted') await openFolder(saved); else folderState = 'prompt';
  }
  await start();

  const need = () => { if (!data) throw new Error('NO_FOLDER'); return data; };
  const writable = () => { if (!editor) throw new Error(READ_ONLY_TAB); };
  /* write the database now; a file that changed under us is a conflict for the person to settle (ADR 0002) */
  async function persist(r, force) {
    if (!r || !r.ok) return r;
    const f = await data.flush({ overwrite: !!force });
    if (f.clash) { clashed = true; return { conflict: true }; }
    clashed = false; return r;
  }
  const withSave = (fn) => async (...a) => { const d = need(); writable(); return persist(await fn(d)(...a), false); };

  const storage = {
    listMaps: async () => need().listMaps(),
    async load(name) { const d = need(); if (clashed) { await d.reload(); clashed = false; } return d.load(name); },
    async loadLegacy() { throw new Error('Old-format files can only be imported from files you open.'); },
    async save(name, obj, base, { force = false } = {}) { const d = need(); writable(); return persist(await d.save(name, obj, base, { force }), force); },
    create: withSave((d) => d.create),
    listSnapshots: async (name) => need().listSnapshots(name),
    readSnapshot: async (name, id) => need().readSnapshot(name, id),
    restore: withSave((d) => d.restore),
  };

  /* the Data folder: choose, renew permission, change */
  const folder = {
    get: async () => handle?.name ?? null,
    state: () => folderState,
    /* resolves to { folder } or null when the picker is cancelled */
    async choose({ change = false } = {}) {
      try {
        if (!test && handle && !change) {
          if ((await handle.requestPermission({ mode: 'readwrite' })) !== 'granted') return null;
          await openFolder(handle);
        } else {
          const h = test ? await navigator.storage.getDirectory() : await globalThis.showDirectoryPicker({ mode: 'readwrite', id: 'sheets-map-data' });
          if (!test) await handles.put(h);
          await openFolder(h);
        }
        return { folder: handle.name };
      } catch (e) { if (e?.name === 'AbortError') return null; throw e; }
    },
  };

  const ai = browserPlatform(memoryBackend()).ai;
  return {
    name: 'web', storage, ai, folder, unsupported, editor,
    readOnlyNotice: editor ? null : READ_ONLY_TAB,
    folderState: () => folderState,
    lastBackup: async () => (data ? data.lastBackup() : null),
  };
}
