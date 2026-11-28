// The Platform contract: the same cases run against browser storage and against the local server (server.py on a throwaway folder).
// Run: node --test scripts/test-platform.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process'; import { pathToFileURL } from 'node:url';
const lib = (f) => import(pathToFileURL(path.join(import.meta.dirname, '../app/src/lib', f)).href);
const { browserPlatform, memoryBackend } = await lib('platform/browser.js'), { serverPlatform } = await lib('platform/server.js'), { emptyData } = await lib('schema.js');
const root = path.resolve(import.meta.dirname, '..'), PORT = 8031, ORIGIN = `http://localhost:${PORT}`;

/* the server platform uses page-relative URLs, so give node's fetch the page's origin */
const realFetch = globalThis.fetch;
globalThis.fetch = (u, init = {}) => (typeof u === 'string' && u.startsWith('/') ? realFetch(ORIGIN + u, { ...init, headers: { Origin: ORIGIN, ...(init.headers || {}) } }) : realFetch(u, init));
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'platform-test-')); fs.mkdirSync(path.join(sandbox, 'data')); fs.mkdirSync(path.join(sandbox, 'maps'));
const srv = spawn('python3', ['server.py'], { cwd: root, stdio: 'ignore', env: { ...process.env, SHEETS_MAP_ROOT: sandbox, PORT: String(PORT) } });
for (let i = 0; i < 40; i++) { try { await realFetch(ORIGIN + '/api/data'); break; } catch { await new Promise((r) => setTimeout(r, 150)); } }
test.after(() => { srv.kill(); fs.rmSync(sandbox, { recursive: true, force: true }); });

const impls = { browser: () => browserPlatform(memoryBackend()).storage, server: () => serverPlatform.storage };
const withTitle = (t) => emptyData(t);
let n = 0; const fresh = () => 'm' + ++n;

for (const [label, make] of Object.entries(impls)) {
  const st = make();
  test(`${label}: create, list, load round trip`, async () => {
    const name = fresh(), r = await st.create(name, withTitle('A'));
    assert.ok(r.ok && r.hash);
    assert.ok((await st.listMaps()).some((m) => m.name === name && m.hasData));
    const got = await st.load(name); assert.equal(got.data.title, 'A'); assert.equal(got.hash, r.hash);
    assert.equal(await st.load('nothing-here'), null);
  });
  test(`${label}: create never overwrites an existing map`, async () => {
    const name = fresh(); await st.create(name, withTitle('A'));
    assert.ok((await st.create(name, withTitle('B'))).conflict);
    assert.equal((await st.load(name)).data.title, 'A');
  });
  test(`${label}: a stale base hash is refused and nothing is written; force overwrites`, async () => {
    const name = fresh(), a = await st.create(name, withTitle('A'));
    const b = await st.save(name, withTitle('B'), a.hash); assert.ok(b.ok);
    const stale = await st.save(name, withTitle('C'), a.hash); assert.ok(stale.conflict);
    assert.equal((await st.load(name)).data.title, 'B');
    assert.ok((await st.save(name, withTitle('C'), a.hash, { force: true })).ok);
    assert.equal((await st.load(name)).data.title, 'C');
  });
  test(`${label}: a Snapshot per save, newest 20 kept, listed newest first, restorable`, async () => {
    const name = fresh(); let h = (await st.create(name, withTitle('v0'))).hash;
    assert.equal((await st.listSnapshots(name)).length, 0);
    for (let i = 1; i <= 25; i++) h = (await st.save(name, withTitle('v' + i), h)).hash;
    const snaps = await st.listSnapshots(name);
    assert.equal(snaps.length, 20);
    assert.ok(snaps.every((s, i) => i === 0 || snaps[i - 1].id > s.id), 'newest first');
    assert.ok(snaps[0].time instanceof Date && !isNaN(snaps[0].time));
    assert.equal((await st.readSnapshot(name, snaps[0].id)).title, 'v24');
    const back = await st.restore(name, snaps[0].id, h);
    assert.ok(back.ok); assert.equal((await st.load(name)).data.title, 'v24');
    assert.equal((await st.listSnapshots(name))[0] && (await st.readSnapshot(name, (await st.listSnapshots(name))[0].id)).title, 'v25', 'restore snapshots the state it replaced');
    assert.ok((await st.restore(name, snaps[1].id, 'stale')).conflict, 'restore is refused like a save');
  });
  test(`${label}: names that point elsewhere are refused; dot-files and Snapshots are never listed`, async () => {
    for (const bad of ['../x', 'a/b', '.hidden', '..', 'a\\b']) await assert.rejects(async () => { const r = await st.create(bad, withTitle('x')); if (r && r.ok) return; throw new Error('refused'); }, undefined, bad);
    await st.create(fresh(), withTitle('x'));
    assert.ok((await st.listMaps()).every((m) => !m.name.startsWith('.') && !m.name.includes('/') && !/\d{8}T/.test(m.name)));
  });
  test(`${label}: a file that is not a map data file is refused`, async () => {
    await assert.rejects(() => st.create(fresh(), { schemaVersion: 1 }));
  });
}
test('a Data file saved through one Platform loads unchanged through the other', async () => {
  const b = browserPlatform(memoryBackend()).storage, s = serverPlatform.storage, name = fresh();
  const d = withTitle('Shared'); d.departments.push({ id: 'd1', name: 'Ops', sort: 1 });
  await b.create(name, d); const fromB = (await b.load(name)).data;
  await s.create(name + 's', fromB); assert.deepEqual((await s.load(name + 's')).data, fromB);
  await b.create(name + 'b', (await s.load(name + 's')).data); assert.deepEqual((await b.load(name + 'b')).data, fromB);
});
test('AI status never contains a key', async () => {
  for (const p of [browserPlatform(memoryBackend()), serverPlatform]) { const s = JSON.stringify(await p.ai.status()); assert.ok(!/apiKey|sk-/i.test(s)); }
  assert.equal((await browserPlatform(memoryBackend()).ai.status()).on, false);
});
