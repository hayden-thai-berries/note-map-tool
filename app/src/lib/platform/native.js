/* The Platform inside the desktop app (Tauri): maps live in a Map folder on disk and the AI key in the system keychain.
 * Every call is an in-process command to the Rust core (src-tauri); there is no server and no HTTP. */
import { dataText, restore, snapshotTime } from './common.js';

const tauri = () => window.__TAURI__;
export const isNative = () => typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

/* a failed command rejects with a plain string; make it an Error so every caller can use .message */
async function call(cmd, args = {}) {
  try { return await tauri().core.invoke(cmd, args); } catch (e) { throw e instanceof Error ? e : new Error(String(e)); }
}

const save = async (name, data, base, force) => {
  const r = await call('save_map', { name, text: dataText(data), base: base ?? null, force });
  return r.result === 'ok' ? { ok: true, hash: r.hash } : { conflict: true };
};

const storage = {
  async listMaps() { return (await call('list_maps')).map((name) => ({ name, hasData: true })); },
  async load(name) { const r = await call('load_map', { name }); return r ? { data: JSON.parse(r.text), hash: r.hash } : null; },
  async loadLegacy() { throw new Error('Old-format files can only be imported from files you open.'); },
  save: (name, data, baseHash, { force = false } = {}) => save(name, data, baseHash, force),
  create: (name, data) => save(name, data, null, false),
  async listSnapshots(name) { return (await call('list_snapshots', { name })).map((id) => ({ id, time: snapshotTime(id) })); },
  async readSnapshot(name, id) { const t = await call('read_snapshot', { name, id }); return t ? JSON.parse(t) : null; },
};
storage.restore = (name, id, baseHash) => restore(storage, name, id, baseHash);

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
};

/* the Map folder: chosen on first launch, remembered, changeable */
const folder = {
  get: () => call('get_map_folder'),
  /* opens the folder picker; resolves to { folder, aiImported } or null if cancelled */
  choose: () => call('choose_map_folder'),
};

export async function nativePlatform() {
  const imported = await call('import_legacy_ai').catch(() => false);
  /* closing the window with unsaved changes asks first, as the browser's leave-page warning does */
  return { name: 'native', storage, ai, folder, startupNotice: imported ? 'Your AI key was moved into the macOS keychain and the old .ai.json file was deleted.' : null };
}

/* called once with a function that says whether there are unsaved changes */
export function guardClose(isDirty) {
  try {
    tauri().window.getCurrentWindow().onCloseRequested(async (event) => {
      if (!isDirty()) return;
      const leave = await tauri().dialog.ask('You have unsaved changes in this map. Quit and lose them?', { title: 'Sheets Map', kind: 'warning' });
      if (!leave) event.preventDefault();
    });
  } catch { /* not in the app */ }
}
