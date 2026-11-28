/* TEST INFRASTRUCTURE ONLY. Injected into the page by the e2e harness (before the app starts) as window.__sheetsMapPlatform.
 * It is a Platform that talks to scripts/lib/test-server.mjs, which stands in for the desktop app's native core over a sandbox folder.
 * The app uses it instead of choosing browser storage or the native core (app/src/lib/platform/index.js). Never shipped. */
(() => {
  const EMPTY_TICKETS = { nextId: 1, tickets: [] };
  const read = async (url, optional) => {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.status === 404 && optional) return { text: null, hash: null };
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return { text: (await r.text()).replace(/^\n+|\n+$/g, ''), hash: r.headers.get('X-Content-Hash') };
  };
  const list = async (url) => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error('Cannot list ' + url); return r.json(); };
  const put = async (url, data, base, force) => {
    const headers = { 'X-Map-Save': '1', 'Content-Type': 'text/plain' };
    if (base) headers['X-Base-Hash'] = base; else headers['X-Map-Create'] = '1';
    if (force) headers['X-Force'] = '1';
    const r = await fetch(url, { method: 'PUT', headers, body: JSON.stringify(data, null, 2) + '\n' });
    if (r.status === 204) return { ok: true, hash: r.headers.get('X-Content-Hash') };
    if (r.status === 409) return { conflict: true };
    throw new Error(`Could not save ${url}: ${r.status}`);
  };
  const time = (id) => { const m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(id); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null; };
  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json());
  const storage = {
    async listMaps() {
      const [d, m] = await Promise.all([list('/api/data'), list('/api/maps')]);
      return [...new Set([...d.map((x) => x.replace(/\.json$/, '')), ...m.map((x) => x.replace(/\.md$/, ''))])].sort().map((name) => ({ name, hasData: d.includes(name + '.json') }));
    },
    async load(name) { const r = await read(`/data/${name}.json`, true); return r.text == null ? null : { data: JSON.parse(r.text), hash: r.hash }; },
    async loadLegacy(name) {
      const [map, flows, tix] = await Promise.all([read(`/maps/${name}.md`), read(`/maps/${name}.flows.md`, true), read(`/maps/${name}.tickets.json`, true)]);
      return { mapMd: map.text, flowsMd: flows.text ?? '', ticketsJson: tix.text == null ? EMPTY_TICKETS : JSON.parse(tix.text) };
    },
    save: (name, data, base, o = {}) => put(`/data/${name}.json`, data, base, !!o.force),
    create: (name, data) => put(`/data/${name}.json`, data, null, false),
    async listSnapshots(name) { return (await list(`/api/snapshots/${name}`)).map((id) => ({ id, time: time(id) })); },
    async readSnapshot(name, id) { const r = await read(`/api/snapshots/${name}/${id}`, true); return r.text == null ? null : JSON.parse(r.text); },
  };
  storage.restore = async (name, id, base) => { const data = await storage.readSnapshot(name, id); const r = await storage.save(name, data, base); return r.ok ? { ...r, data } : r; };
  const ai = {
    status: () => fetch('/api/ai/status', { cache: 'no-store' }).then((r) => r.json()),
    test: () => post('/api/ai/test'),
    send: (req) => post('/api/ai/send', req),
    settings: () => fetch('/api/ai/settings').then((r) => r.json()),
    configure: (c) => post('/api/ai/configure', c),
    remove: () => post('/api/ai/remove'),
    canConfigure: true,
  };
  window.__sheetsMapPlatform = { name: 'test', storage, ai };
})();
