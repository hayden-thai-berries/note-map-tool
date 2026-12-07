// The Platform contract on browser storage (in memory here). The same cases run against the native core in src-tauri/src/store.rs (cargo test).
// Run: node --test scripts/test-platform.mjs
import test, { after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const lib = (f) => import(pathToFileURL(path.join(import.meta.dirname, '../app/src/lib', f)).href);
const { browserPlatform, memoryBackend } = await lib('platform/browser.js'), { emptyData } = await lib('schema.js');
const { cloudStorage } = await lib('platform/cloud.js'), { canonical } = await lib('cloud/canonical.js'), ops = await lib('ops.js'), { validate } = await lib('schema.js');
const session = await import(pathToFileURL(path.join(import.meta.dirname, 'lib/cloud-session.mjs')).href);
/* the cloud storage is made on first use, so these cases fail with "Local Supabase is not running" (and the rest still run) when it is not */
const lazy = (make) => { let st; const get = async () => (st ||= await make()); return new Proxy({}, { get: (_, m) => async (...a) => (await get())[m](...a) }); };
const cloudAs = (user) => lazy(async () => cloudStorage((await user()).client));
const { dataFolder } = await lib('store/folder.js'), { openNode } = await import(pathToFileURL(path.join(import.meta.dirname, 'lib/node-sqlite-driver.mjs')).href);
const { memoryFolder } = await import(pathToFileURL(path.join(import.meta.dirname, 'lib/store-fixtures.mjs')).href);
const localLazy = () => lazy(() => dataFolder({ folder: memoryFolder(), openDriver: openNode, autoFlush: false }));
const impls = { local: localLazy, browser: () => browserPlatform(memoryBackend()).storage, cloud: () => cloudAs(session.aal2User) };
after(() => session.cleanup());
const withTitle = (t) => emptyData(t);
const RUN = Math.random().toString(36).slice(2, 8);   // map names are global in the cloud, so each run uses its own
let n = 0; const fresh = () => `m${RUN}${++n}`;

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
  // the Data folder takes Snapshots on a timer, not per save: test-store-folder.mjs covers that rule
  test(`${label}: a Snapshot per save, newest 20 kept, listed newest first, restorable`, { skip: label === 'local' && 'timing rule: see test-store-folder.mjs' }, async () => {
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
test('AI status never contains a key, and AI is off in the browser', async () => {
  const p = browserPlatform(memoryBackend()), st = await p.ai.status();
  assert.ok(!/apiKey|sk-/i.test(JSON.stringify(st))); assert.equal(st.on, false);
});

test('sha256 fallback (no crypto.subtle) matches the real SHA-256', async () => {
  const { sha256Bytes, sha256 } = await lib('platform/common.js');
  const { createHash } = await import('node:crypto');
  const enc = new TextEncoder();
  for (const s of ['', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'é日本語 '.repeat(500), JSON.stringify({ a: 1 }).repeat(3000)]) {
    assert.equal(sha256Bytes(enc.encode(s)), createHash('sha256').update(s).digest('hex'));
  }
  const real = globalThis.crypto; // pretend we are on http://<ip>, where crypto.subtle is missing
  Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
  try { assert.equal(await sha256('abc'), createHash('sha256').update('abc').digest('hex')); }
  finally { Object.defineProperty(globalThis, 'crypto', { value: real, configurable: true }); }
});

/* ---------------------------------------------------------------- the cloud: exact round trip (ticket 02) */
const dataDir = path.join(import.meta.dirname, '../data');
const cloud = lazy(async () => cloudStorage((await session.aal2User()).client));
const roundTrip = async (st, data) => { const name = fresh(), r = await st.create(name, data); assert.ok(r.ok, 'create'); const got = await st.load(name); return { name, r, got }; };

for (const f of fs.readdirSync(dataDir).filter((x) => x.endsWith('.json'))) {
  test(`cloud: data/${f} comes back equal after create and load, and passes validate()`, async () => {
    const data = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8'));
    const { got, r } = await roundTrip(cloud, data);
    assert.deepEqual(canonical(got.data), canonical(data));
    assert.deepEqual(validate(got.data), []);
    assert.equal(got.hash, r.hash);
  });
}

import { richMap } from './lib/rich-map.mjs';
test('the rich test map is valid and has every kind in Removed', () => {
  const d = richMap();
  assert.deepEqual(validate(d), []);
  assert.deepEqual([...new Set(d.removed.map((r) => r.kind))].sort(), ['app', 'flow', 'flowlink', 'link', 'note', 'sheet', 'step', 'ticket']);
});
test('cloud: a map using every kind of Entry, with every kind in Removed, comes back equal', async () => {
  const data = richMap(), { got } = await roundTrip(cloud, data);
  assert.deepEqual(canonical(got.data), canonical(data));
  assert.deepEqual(validate(got.data), []);
  assert.deepEqual(got.data.removed.map((r) => r.id), data.removed.map((r) => r.id), 'Removed keeps its order');
});

test('cloud: a field with no column is refused and nothing is stored', async () => {
  const data = richMap(); data.sheets[0].invented = 'x';
  const name = fresh(); await assert.rejects(() => cloud.create(name, data), /invented/);
  assert.equal(await cloud.load(name), null);
  const top = withTitle('x'); top.surprise = 1; await assert.rejects(() => cloud.create(fresh(), top), /surprise/);
  const ok = richMap(), good = await roundTrip(cloud, ok); ok.flows[0].steps[0].invented = 1;
  await assert.rejects(() => cloud.save(good.name, ok, good.r.hash), /invented/);
  assert.deepEqual(canonical((await cloud.load(good.name)).data), canonical(good.got.data));
});

test('cloud: canonical ignores key order, null versus absent for optional fields and empty versus absent for the five lists, nothing else', () => {
  const a = { schemaVersion: 1, title: 't', departments: [{ id: 'd', name: 'n', text: [], sections: [], members: [] }], sheets: [{ id: 's', kind: 'sheet', name: 'n', departmentId: null, sectionId: null, owner: '', details: [], crit: null, url: null, note: '', sort: 1, type: null, docs: [] }], links: [], flows: [], tickets: { nextId: 1, extra: {}, items: [{ id: 't', title: 't', type: 'task', status: 'todo', owner: '', updated: '', sort: 1, log: [], url: null }] }, removed: [], meta: {}, flowLinks: [] };
  const b = structuredClone(a); delete b.flowLinks; delete b.departments[0].members; delete b.sheets[0].type; delete b.sheets[0].docs; delete b.tickets.items[0].log; delete b.tickets.items[0].url; b.sheets[0] = Object.fromEntries(Object.entries(b.sheets[0]).reverse());
  assert.deepEqual(canonical(a), canonical(b));
  for (const mutate of [(x) => { x.sheets[0].crit = ''; }, (x) => { x.sheets[0].url = undefined; }, (x) => { x.sheets[0].sort = 2; }, (x) => { x.sheets[0].details = null; }, (x) => { x.sheets[0].usedBy = []; }]) {
    const c = structuredClone(b); mutate(c); assert.notDeepEqual(canonical(a), canonical(c));
  }
});

test('cloud: a stale base hash is refused and nothing is written; force overwrites and keeps a Snapshot of the previous version', async () => {
  const name = fresh(), a = await cloud.create(name, richMap());
  const v2 = richMap(); v2.title = 'B'; const b = await cloud.save(name, v2, a.hash); assert.ok(b.ok);
  const before = (await cloud.listSnapshots(name)).length;
  const v3 = richMap(); v3.title = 'C';
  assert.ok((await cloud.save(name, v3, a.hash)).conflict);
  assert.equal((await cloud.load(name)).data.title, 'B'); assert.equal((await cloud.listSnapshots(name)).length, before, 'a refused save takes no Snapshot');
  assert.ok((await cloud.save(name, v3, a.hash, { force: true })).ok);
  assert.equal((await cloud.load(name)).data.title, 'C');
  const snaps = await cloud.listSnapshots(name); assert.equal(snaps.length, before + 1);
  assert.equal((await cloud.readSnapshot(name, snaps[0].id)).title, 'B');
  assert.deepEqual(canonical(await cloud.readSnapshot(name, snaps[0].id)), canonical(v2), 'the Snapshot is the whole previous version');
});

const WHY = { missing: /foreign key/, tiny: /free canvas/, noPos: /free canvas/, noTarget: /foreign key/ };
test('cloud: a save that fails halfway changes nothing and takes no Snapshot', async () => {
  const name = fresh(), a = await cloud.create(name, richMap()), good = await cloud.load(name);
  const missing = richMap(); missing.links.push({ id: 'l_bad', fromId: 'no_such_card', toId: missing.sheets[0].id, label: '', sort: 999999999 });
  const tiny = richMap(); tiny.flows.find((f) => f.layout === 'free').steps[0].w = 5;
  const noPos = richMap(); delete noPos.flows.find((f) => f.layout === 'free').steps[1].x;
  const noTarget = richMap(); noTarget.tickets.items[0].targetId = 'nothing_here';
  for (const [what, data] of Object.entries({ missing, tiny, noPos, noTarget })) {
    await assert.rejects(() => cloud.save(name, data, a.hash), WHY[what], what);
    assert.equal((await cloud.listSnapshots(name)).length, 0, `${what}: no Snapshot`);
    const now = await cloud.load(name); assert.equal(now.hash, a.hash); assert.deepEqual(canonical(now.data), canonical(good.data), `${what}: nothing changed`);
  }
});

test('cloud: newest 20 Snapshots kept, and restore puts one back and can itself be undone', async () => {
  const name = fresh(); let h = (await cloud.create(name, withTitle('v0'))).hash;
  for (let i = 1; i <= 22; i++) h = (await cloud.save(name, withTitle('v' + i), h)).hash;
  const snaps = await cloud.listSnapshots(name); assert.equal(snaps.length, 20);
  assert.equal((await cloud.readSnapshot(name, snaps[19].id)).title, 'v2', 'the two oldest are gone');
  const back = await cloud.restore(name, snaps[5].id, h); assert.ok(back.ok); assert.equal((await cloud.load(name)).data.title, 'v16');
  const after = await cloud.listSnapshots(name); assert.equal(after.length, 20);
  assert.equal((await cloud.readSnapshot(name, after[0].id)).title, 'v22', 'the restore took a Snapshot of what it replaced');
  assert.ok((await cloud.restore(name, after[0].id, back.hash)).ok); assert.equal((await cloud.load(name)).data.title, 'v22', 'undone');
});

test('cloud: an aal1 session, another user and no session cannot see or change the owner\'s map', async () => {
  const owner = await session.aal2User(), name = fresh(), mine = cloudStorage(owner.client), r = await mine.create(name, richMap());
  assert.ok(r.ok);
  const strangers = { 'aal1 session of the owner': (async () => { const c = (await session.aal1User()).client; await c.auth.signInWithPassword({ email: owner.email, password: owner.password }); return c; })(),
    'another user at aal2': (async () => (await session.aal2User()).client)(), 'another user at aal1': (async () => (await session.aal1User()).client)(), 'no session': session.noSession() };
  for (const [who, c] of Object.entries(strangers)) {
    const st = cloudStorage(await c);
    assert.deepEqual((await st.listMaps()).filter((m) => m.name === name), [], `${who}: listMaps`);
    assert.equal(await st.load(name), null, `${who}: load`);
    await assert.rejects(() => st.save(name, withTitle('hacked'), r.hash), undefined, `${who}: save`);
    await assert.rejects(() => st.save(name, withTitle('hacked'), r.hash, { force: true }), undefined, `${who}: forced save`);
    await assert.rejects(() => st.create(name, withTitle('hacked')).then((x) => { if (x.conflict) throw new Error('conflict'); }), undefined, `${who}: create`);
    assert.deepEqual(await st.listSnapshots(name).catch(() => []), [], `${who}: listSnapshots`);
  }
  const still = await mine.load(name); assert.equal(still.hash, r.hash); assert.equal(still.data.title, 'Rich');
});
