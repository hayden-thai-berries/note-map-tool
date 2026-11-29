/* The Platform storage that keeps maps in Supabase (ADR 0005). Same interface and return shapes as browser.js storage,
 * backed by the SQL functions load_map / save_map / create_map / list_snapshots / read_snapshot (supabase/migrations).
 * Online only: no local copy yet. The caller passes a supabase-js client that is already signed in (aal2).
 * The Base hash is a version token made here (sha256 of the Data file text) and stored by the database. */
import { dataText, isDataFile, sha256, validName, restore, snapshotTime } from './common.js';

const bad = (name) => { if (!validName(name)) throw new Error(`"${name}" is not a valid map name.`); };

/* no session, or a session that is not aal2: the API answers 401/403 or "permission denied" */
const signedOut = (e) => e && (e.code === '42501' || e.status === 401 || e.status === 403 || /JWT|permission denied/i.test(e.message || ''));
const fail = (e) => Object.assign(new Error(e.message || String(e)), { code: e.code });

export function cloudStorage(client) {
  const rpc = async (fn, args) => { const { data, error } = await client.rpc(fn, args); if (error) throw fail(error); return data; };
  async function write(name, data, baseHash, { force = false } = {}) {
    bad(name);
    if (!isDataFile(data)) throw new Error('That is not a map data file.');
    const hash = await sha256(dataText(data));
    const r = baseHash == null && !force
      ? await rpc('create_map', { p_map_id: name, p_data: data, p_new_hash: hash })
      : await rpc('save_map', { p_map_id: name, p_data: data, p_base_hash: baseHash ?? null, p_new_hash: hash, p_force: !!force });
    return r.conflict ? { conflict: true } : { ok: true, hash: r.hash };
  }
  const storage = {
    async listMaps() {
      const { data, error } = await client.from('maps').select('id');
      if (error) { if (signedOut(error)) return []; throw fail(error); }
      return data.map((m) => m.id).sort().map((name) => ({ name, hasData: true }));
    },
    async load(name) {
      bad(name);
      const { data, error } = await client.rpc('load_map', { p_map_id: name });
      if (error) { if (signedOut(error)) return null; throw fail(error); }
      return data ? { data: data.data, hash: data.hash } : null;
    },
    async loadLegacy() { throw new Error('Old-format files can only be imported from files you open.'); },
    save: write,
    create: (name, data) => write(name, data, null),
    /* Snapshots, newest first: [{ id, time }] */
    async listSnapshots(name) {
      bad(name);
      return (await rpc('list_snapshots', { p_map_id: name })).map((id) => ({ id, time: snapshotTime(id) }));
    },
    async readSnapshot(name, id) { bad(name); return (await rpc('read_snapshot', { p_map_id: name, p_id: id })) ?? null; },
  };
  storage.restore = (name, id, baseHash) => restore(storage, name, id, baseHash);
  return storage;
}
