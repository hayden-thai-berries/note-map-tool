// The Platform contract on browser storage (in memory here). The same cases run against the native core in src-tauri/src/store.rs (cargo test).
// Run: node --test scripts/test-platform.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const lib = (f) => import(pathToFileURL(path.join(import.meta.dirname, '../app/src/lib', f)).href);
const { browserPlatform, memoryBackend } = await lib('platform/browser.js'), { emptyData } = await lib('schema.js');
const impls = { browser: () => browserPlatform(memoryBackend()).storage };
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
