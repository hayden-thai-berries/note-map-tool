/* The Platform inside the desktop app (Tauri), ADR 0006: the same store, Data folder and sqlite-wasm driver as the web build (data-api.js),
 * running in the webview. The Rust core (src-tauri) only reads and writes the files in the Data folder and keeps the AI key in the system keychain.
 * There is one window, so no Web Locks: this window is always the editor. */
import { dataFolder } from '../store/folder.js';
import { tauriFolder } from '../store/folders/tauri.js';
import { dataApi } from './data-api.js';

const tauri = () => window.__TAURI__;
export const isNative = () => typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

/* a failed command rejects with a plain string; make it an Error so every caller can use .message */
async function call(cmd, args = {}, options) {
  try { return await tauri().core.invoke(cmd, args, options); } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

const offline = { on: false, provider: null, label: null, problem: 'The AI could not be reached.' };
const ai = {
  status: () => call('ai_status').catch(() => offline),
  test: () => call('ai_test').catch((e) => ({ ok: false, error: e.message })),
  send: ({ system, user, maxTokens }) => call('ai_send', { system, user, maxTokens }).catch((e) => ({ ok: false, error: e.message })),
  /* the AI settings form: provider and model are shown, the key never comes back */
  settings: () => call('ai_settings'),
  configure: ({ provider, key, model }) => call('ai_set_config', { provider, key: key || null, model: model || null }),
  remove: () => call('ai_remove'),
  canConfigure: true,
  /* what this OS calls the place the key is kept ("macOS Keychain", "Windows Credential Manager"); filled in by nativePlatform */
  keyStoreLabel: 'system keychain',
};

export async function nativePlatform() {
  const imported = await call('import_legacy_ai').catch(() => false);
  const keyStoreLabel = await call('ai_key_store_label').catch(() => ai.keyStoreLabel);
  let data = null, path = null;
  const { storage, importing, lastBackup } = dataApi({ getData: () => data });

  async function openFolder() {
    const { wasmDriver } = await import('../store/drivers/wasm.js');
    data = await dataFolder({ folder: tauriFolder(call), openDriver: await wasmDriver(), autoFlush: true });
  }
  path = await call('get_data_folder');
  if (path) await openFolder();

  /* the Data folder: chosen on first launch, remembered by the Rust core, changeable */
  const folder = {
    get: async () => path,
    state: () => (path ? 'ready' : 'none'),
    /* opens the folder picker; resolves to { folder, aiImported } or null if cancelled. The old database is flushed before it is left. */
    async choose() {
      const r = await call('choose_data_folder');
      if (!r) return null;
      if (data) { await data.flush().catch(() => {}); await data.close(); data = null; }
      path = r.folder; await openFolder();
      return r;
    },
  };

  return {
    name: 'native', storage, ai: { ...ai, keyStoreLabel }, folder, ...importing, lastBackup,
    /* old .json Data files in the Data folder, for Import existing maps; the Rust command only reads them */
    readOldStorage: async () => (await call('folder_legacy_maps')).map(({ name, text }) => {
      let d = null; try { d = JSON.parse(text); } catch { /* reported as a failed import */ }
      return { name, data: d };
    }),
    oldStorageLabel: 'the .json files in your Data folder',
    /* write unsaved database changes now (the window is about to close) */
    flush: async () => (data ? data.flush() : { ok: true, wrote: false }),
    startupNotice: imported ? `Your AI key was moved into the ${keyStoreLabel} and the old .ai.json file was deleted.` : null,
  };
}

/* called once with a function that says whether there are unsaved changes, and the Platform's flush */
export function guardClose(isDirty, flush) {
  try {
    tauri().window.getCurrentWindow().onCloseRequested(async (event) => {
      /* the database is written a second after each save; write it now so a quit right after a save loses nothing */
      let clash = false;
      try { clash = !!(await flush()).clash; } catch { clash = true; }
      if (!isDirty() && !clash) return;
      const text = clash ? 'Your latest changes could not be saved to the Data folder (the file may have changed on disk). Quit and lose them?' : 'You have unsaved changes in this map. Quit and lose them?';
      const leave = await tauri().dialog.ask(text, { title: 'Sheets Map', kind: 'warning' });
      if (!leave) event.preventDefault();
    });
  } catch { /* not in the app */ }
}
