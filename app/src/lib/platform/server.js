/* The Platform that talks to the local server (server.py). It is the only place that knows these URLs and headers.
 * Rules (docs/DESIGN.md): every read keeps the file's hash; every save sends it back as X-Base-Hash,
 * and a 409 means the file changed since it was loaded, so nothing was written. */
import { dataText, restore, snapshotTime } from './common.js';

const EMPTY_TICKETS = { nextId: 1, tickets: [] };

async function read(url, { optional = false } = {}) {
  const r = await fetch(url, { cache: 'no-store' });
  if (r.status === 404 && optional) return { text: null, hash: null };
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return { text: (await r.text()).replace(/^\n+|\n+$/g, ''), hash: r.headers.get('X-Content-Hash') };
}

async function list(url, what) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Cannot list ${what}: is server.py running?`);
  return r.json();
}

/* base = null creates the file (refused if the name is taken) */
async function put(url, text, base, force) {
  const headers = { 'X-Map-Save': '1', 'Content-Type': 'text/plain' };
  if (base) headers['X-Base-Hash'] = base; else headers['X-Map-Create'] = '1';
  if (force) headers['X-Force'] = '1';
  const r = await fetch(url, { method: 'PUT', headers, body: text });
  if (r.status === 204) return { ok: true, hash: r.headers.get('X-Content-Hash') };
  if (r.status === 409) return { conflict: true };
  throw new Error(`Could not save ${url}: ${r.status}`);
}

const storage = {
  /* [{ name, hasData }]: every map that has a Data file or old files */
  async listMaps() {
    const [d, m] = await Promise.all([list('/api/data', 'data files'), list('/api/maps', 'maps')]);
    const names = [...new Set([...d.map((x) => x.replace(/\.json$/, '')), ...m.map((x) => x.replace(/\.md$/, ''))])].sort();
    return names.map((name) => ({ name, hasData: d.includes(name + '.json') }));
  },
  /* { data, hash }, or null if the map has no Data file yet */
  async load(name) {
    const r = await read(`/data/${name}.json`, { optional: true });
    return r.text == null ? null : { data: JSON.parse(r.text), hash: r.hash };
  },
  /* the old files: maps/<name>.md + <name>.flows.md + <name>.tickets.json (the last two may not exist). Read only. */
  async loadLegacy(name) {
    const [map, flows, tix] = await Promise.all([read(`/maps/${name}.md`), read(`/maps/${name}.flows.md`, { optional: true }), read(`/maps/${name}.tickets.json`, { optional: true })]);
    return { mapMd: map.text, flowsMd: flows.text ?? '', ticketsJson: tix.text == null ? EMPTY_TICKETS : JSON.parse(tix.text) };
  },
  /* { ok, hash } saved; { conflict } the file changed since it was loaded, nothing written */
  save: (name, data, baseHash, { force = false } = {}) => put(`/data/${name}.json`, dataText(data), baseHash, force),
  /* never over an existing file: { conflict } means the name is taken */
  create: (name, data) => put(`/data/${name}.json`, dataText(data), null, false),
  /* Snapshots, newest first: [{ id, time }] */
  async listSnapshots(name) { return (await list(`/api/snapshots/${name}`, 'snapshots')).map((id) => ({ id, time: snapshotTime(id) })); },
  async readSnapshot(name, id) { const r = await read(`/api/snapshots/${name}/${id}`, { optional: true }); return r.text == null ? null : JSON.parse(r.text); },
};
storage.restore = (name, id, baseHash) => restore(storage, name, id, baseHash);

const json = async (url, init, offline) => {
  try { return await (await fetch(url, init)).json(); } catch { return offline; }
};

const ai = {
  /* on/off, the provider's name and, when off, what to fix. The key and model stay on the server. */
  status: () => json('/api/ai/status', { cache: 'no-store' }, { on: false, provider: null, label: null, problem: 'Could not reach the local server, so AI is unavailable.' }),
  /* one tiny request to the provider, to prove the key works. Sends no map data. */
  test: () => json('/api/ai/test', { method: 'POST', headers: { 'X-Map-Save': '1' } }, { ok: false, error: 'Could not reach the local server.' }),
  /* The page built the request; the server adds the key, calls the configured provider and returns the raw answer: { ok: true, text, provider, label } or { ok: false, error } */
  send: ({ system, user, maxTokens }) => json('/api/ai/send', { method: 'POST', headers: { 'X-Map-Save': '1', 'Content-Type': 'application/json' }, body: JSON.stringify({ system, user, maxTokens }) }, { ok: false, error: 'Could not reach the local server.' }),
};

export const serverPlatform = { name: 'server', storage, ai };
