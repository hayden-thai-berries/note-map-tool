// Ticket 02: the store — Data file <-> tables, exact round trip, changed rows only (ADR 0006). Written before the code.
// Run: node --test scripts/test-store.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lib, freshStore, changes, dataFiles } from './lib/store-fixtures.mjs';
import { richMap } from './lib/rich-map.mjs';
const { canonical } = await lib('store/canonical.js'), { validate, emptyData } = await lib('schema.js');
const { dataText, sha256 } = await lib('platform/common.js');

for (const { file, data } of dataFiles()) {
  test(`data/${file} comes back equal after create and load, and passes validate()`, async () => {
    const { st } = await freshStore(), r = await st.create('m', data);
    assert.ok(r.ok);
    const got = await st.load('m');
    assert.deepEqual(canonical(got.data), canonical(data));
    assert.deepEqual(validate(got.data), []);
    assert.equal(got.hash, r.hash);
  });
}

test('a map using every kind of Entry, with every kind in Removed, comes back equal and in order', async () => {
  const { st } = await freshStore(), data = richMap();
  await st.create('rich', data);
  const got = (await st.load('rich')).data;
  assert.deepEqual(canonical(got), canonical(data));
  assert.deepEqual(got.removed.map((r) => r.id), data.removed.map((r) => r.id), 'Removed keeps its order');
});

test('the Base hash is sha256 of the Data file text, as before', async () => {
  const { st } = await freshStore(), data = richMap(), r = await st.create('m', data);
  assert.equal(r.hash, await sha256(dataText((await st.load('m')).data)));
});

test('the data really is in tables: one row per Card, per Link, per Flow step', async () => {
  const { st, db } = await freshStore(), data = richMap(); await st.create('m', data);
  const n = (t) => db.all(`select count(*) as n from ${t} where map_id = 'm'`)[0].n;
  assert.equal(n('cards'), data.sheets.length + data.removed.filter((r) => r.kind === 'sheet' || r.kind === 'app').length);
  assert.ok(n('links') >= data.links.length);
  assert.ok(n('flow_steps') >= data.flows.reduce((s, f) => s + f.steps.length, 0));
});

test('two maps live side by side and are listed by name', async () => {
  const { st } = await freshStore();
  await st.create('b', emptyData('B')); await st.create('a', emptyData('A'));
  assert.deepEqual((await st.listMaps()).map((m) => m.name), ['a', 'b']);
  assert.equal((await st.load('a')).data.title, 'A');
  assert.equal(await st.load('nothing-here'), null);
});

test('create never overwrites; a stale Base hash is refused; force overwrites', async () => {
  const { st } = await freshStore(), a = await st.create('m', emptyData('A'));
  assert.ok((await st.create('m', emptyData('B'))).conflict);
  const b = await st.save('m', emptyData('B'), a.hash); assert.ok(b.ok);
  assert.ok((await st.save('m', emptyData('C'), a.hash)).conflict);
  assert.equal((await st.load('m')).data.title, 'B');
  assert.ok((await st.save('m', emptyData('C'), a.hash, { force: true })).ok);
  assert.equal((await st.load('m')).data.title, 'C');
});

test('a save that changes nothing writes nothing', async () => {
  const { st, db } = await freshStore(), data = richMap(), r = await st.create('m', data);
  const before = changes(db);
  const again = await st.save('m', structuredClone(data), r.hash);
  assert.ok(again.ok); assert.equal(again.hash, r.hash); assert.equal(again.unchanged, true);
  assert.equal(changes(db), before, 'no row touched');
});

test('a save writes only the rows that changed', async () => {
  const { st, db } = await freshStore(), data = richMap(), r = await st.create('m', data);
  const edited = structuredClone(data); edited.sheets[0].name = 'Renamed';
  const before = changes(db);
  assert.ok((await st.save('m', edited, r.hash)).ok);
  assert.ok(changes(db) - before <= 2, `one Card row and the maps row, not ${changes(db) - before}`);
  assert.equal((await st.load('m')).data.sheets[0].name, 'Renamed');
});

test('adding and deleting Entries touches only those rows', async () => {
  const { st, db } = await freshStore(), data = richMap(), r = await st.create('m', data);
  const edited = structuredClone(data);
  edited.links.pop();
  const top = Math.max(...edited.tickets.items.map((t) => t.sort));   // Entries are kept in sort order; a new one sorts last
  edited.tickets.items.push({ ...structuredClone(edited.tickets.items[0]), id: 't_new', title: 'New', log: [], sort: top + 1024 });
  edited.tickets.nextId += 1;
  const before = changes(db);
  const s = await st.save('m', edited, r.hash); assert.ok(s.ok);
  assert.ok(changes(db) - before <= 4, `delete a Link, insert a Ticket, update maps; got ${changes(db) - before}`);
  assert.deepEqual(canonical((await st.load('m')).data), canonical(edited));
});

test('a field with no column is refused, named, and nothing is written', async () => {
  const { st } = await freshStore(), data = richMap(); data.sheets[0].invented = 'x';
  await assert.rejects(() => st.create('m', data), /invented/);
  assert.equal(await st.load('m'), null);
  const ok = richMap(), r = await st.create('ok', ok), bad = structuredClone(ok); bad.flows[0].steps[0].invented = 1;
  await assert.rejects(() => st.save('ok', bad, r.hash), /invented/);
  assert.deepEqual(canonical((await st.load('ok')).data), canonical(ok));
});

test('a save that fails partway changes nothing', async () => {
  const { st } = await freshStore(), good = richMap(), r = await st.create('m', good);
  const missing = richMap(); missing.links.push({ id: 'l_bad', fromId: 'no_such_card', toId: missing.sheets[0].id, label: '', sort: 999999999 });
  const tiny = richMap(); tiny.flows.find((f) => f.layout === 'free').steps[0].w = 5;
  const noTarget = richMap(); noTarget.tickets.items[0].targetId = 'nothing_here';
  for (const [what, data] of Object.entries({ missing, tiny, noTarget })) {
    await assert.rejects(() => st.save('m', data, r.hash), undefined, what);
    const now = await st.load('m');
    assert.equal(now.hash, r.hash, `${what}: hash`); assert.deepEqual(canonical(now.data), canonical(good), `${what}: data`);
  }
});

test('names that point elsewhere and files that are not maps are refused', async () => {
  const { st } = await freshStore();
  for (const bad of ['../x', 'a/b', '.hidden', '..', 'a\\b']) await assert.rejects(async () => { const r = await st.create(bad, emptyData('x')); if (r && r.ok) return; throw new Error('refused'); }, undefined, bad);
  await assert.rejects(() => st.create('m', { schemaVersion: 1 }));
});
