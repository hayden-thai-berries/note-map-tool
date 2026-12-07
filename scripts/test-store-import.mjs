// Ticket 06: importing existing maps (old browser storage, .json Data files) into the store (ADR 0006). Written before the code.
// importMaps(storage, [{ name, data }]) -> { imported: [name], skipped: [name], renamed: [{ from, to }], failed: [{ name, error }] }
// Run: node --test scripts/test-store-import.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lib, freshStore, dataFiles } from './lib/store-fixtures.mjs';
import { richMap } from './lib/rich-map.mjs';
const { importMaps } = await lib('store/import.js'), { canonical } = await lib('store/canonical.js'), { emptyData } = await lib('schema.js');

test('every map comes in with its name and every id, equal to the source', async () => {
  const { st } = await freshStore();
  const sources = [{ name: 'rich', data: richMap() }, ...dataFiles().map(({ file, data }) => ({ name: file.replace(/\.json$/, ''), data }))];
  const frozen = structuredClone(sources);
  const r = await importMaps(st, sources);
  assert.deepEqual(r.imported.sort(), sources.map((s) => s.name).sort());
  for (const s of sources) assert.deepEqual(canonical((await st.load(s.name)).data), canonical(s.data), s.name);
  assert.deepEqual(sources, frozen, 'sources untouched');
});

test('importing again is safe: same content is skipped, different content is never overwritten', async () => {
  const { st } = await freshStore();
  await importMaps(st, [{ name: 'a', data: emptyData('A') }]);
  const again = await importMaps(st, [{ name: 'a', data: emptyData('A') }]);
  assert.deepEqual(again.skipped, ['a']); assert.deepEqual(again.imported, []);
  const changed = await importMaps(st, [{ name: 'a', data: emptyData('A2') }]);
  assert.deepEqual(changed.renamed, [{ from: 'a', to: 'a-imported' }]);
  assert.equal((await st.load('a')).data.title, 'A', 'the existing map is kept');
  assert.equal((await st.load('a-imported')).data.title, 'A2');
});

test('a bad source is reported by name and the others still come in', async () => {
  const { st } = await freshStore();
  const broken = richMap(); broken.links.push({ id: 'l_bad', fromId: 'no_such_card', toId: broken.sheets[0].id, label: '', sort: 999999999 });
  const r = await importMaps(st, [{ name: 'good', data: emptyData('G') }, { name: 'bad', data: broken }, { name: 'junk', data: { hello: 1 } }]);
  assert.deepEqual(r.imported, ['good']);
  assert.deepEqual(r.failed.map((f) => f.name).sort(), ['bad', 'junk']);
  assert.ok(r.failed.every((f) => typeof f.error === 'string' && f.error.length));
  assert.equal(await st.load('bad'), null);
});
