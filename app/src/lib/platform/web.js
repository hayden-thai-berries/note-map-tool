/* The web Platform (ADR 0006): maps live in one SQLite file, sheets-map.db, in a Data folder the person picks (File System Access
 * API; Edge and Chrome). The database is held in memory (sqlite-wasm) and written whole after every save.
 * The folder handle is kept in IndexedDB; a new visit needs one click to renew permission (requestPermission wants a user gesture).
 * The first tab takes the Web Lock `sheets-map-editor`; other tabs are read-only, and queue for the lock: when the first tab closes, the
 * queued tab reloads from disk and becomes the editor. AI: the key sits in this origin's browser storage (never in the Data folder) and the provider is called with fetch (ticket 08).
 * TEST ONLY: window.__sheetsMapTestDirectory = true makes the Data folder the browser's private OPFS root instead of the picker. */
import { dataFolder } from '../store/folder.js';
import { fsaFolder } from '../store/folders/fsa.js';
import { dataApi } from './data-api.js';
import { readOldStorage } from './browser.js';
import { webAi } from '../ai-web.js';

const HANDLE_DB = 'sheets-map-folder', LOCK = 'sheets-map-editor';
const READ_ONLY_TAB = 'This map is open for editing in another tab or window, so this one is read-only. Close the other one to edit here.';

function handleStore() {
  const open = () => new Promise((res, rej) => { const r = indexedDB.open(HANDLE_DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const run = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction('h', mode), q = fn(t.objectStore('h')); t.oncomplete = () => { d.close(); res(q?.result); }; t.onerror = () => rej(t.error); }); };
  return { get: () => run('readonly', (o) => o.get('folder')).catch(() => null), put: (h) => run('readwrite', (o) => o.put(h, 'folder')) };
}

/* the AI key and provider: localStorage of this origin, nothing else; it is never written to the Data folder */
function storageKv() {
  const k = (n) => 'sheets-map-ai:' + n;
  return {
    get: async (n) => { try { const v = localStorage.getItem(k(n)); return v == null ? null : JSON.parse(v); } catch { return null; } },
    set: async (n, v) => { try { localStorage.setItem(k(n), JSON.stringify(v)); } catch { throw new Error('This browser would not store the key.'); } },
    del: async (n) => { try { localStorage.removeItem(k(n)); } catch { /* nothing to remove */ } },
  };
}

export const canPickFolder = () => !!globalThis.__sheetsMapTestDirectory || typeof globalThis.showDirectoryPicker === 'function';

export async function webPlatform() {
  const test = !!globalThis.__sheetsMapTestDirectory, handles = handleStore();
  const unsupported = !canPickFolder();
  let data = null, handle = null, folderState = 'none', editor = true;
  const watchers = new Set();
  const writable = () => { if (!editor) throw new Error(READ_ONLY_TAB); };
  const { storage, importing, lastBackup, forgetClash } = dataApi({ getData: () => data, writable });

  if (!unsupported) {
    /* take the editor lock and hold it for the life of the tab; a tab that does not get it is read-only */
    editor = await new Promise((res) => {
      if (!navigator.locks) return res(true);
      navigator.locks.request(LOCK, { ifAvailable: true }, (lock) => { res(!!lock); return lock ? new Promise(() => {}) : undefined; });
    });
    if (!editor) {
      /* wait in line: granted when the editing tab closes. Reload from disk first, because that tab may have written since. */
      navigator.locks.request(LOCK, async () => {
        try { if (data) await data.reload(); forgetClash(); } catch { /* the next load shows the problem */ }
        editor = true; watchers.forEach((f) => f());
        return new Promise(() => {});
      });
    }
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

  const ai = webAi({ kv: storageKv(), fetch: (...a) => globalThis.fetch(...a) });
  return {
    name: 'web', storage, ai, folder, unsupported, readOldStorage: () => readOldStorage(), ...importing,
    get editor() { return editor; },
    get readOnlyNotice() { return editor ? null : READ_ONLY_TAB; },
    /* called when this tab becomes the editor; returns a function that stops listening */
    onEditor: (f) => { watchers.add(f); return () => watchers.delete(f); },
    folderState: () => folderState,
    lastBackup,
  };
}
