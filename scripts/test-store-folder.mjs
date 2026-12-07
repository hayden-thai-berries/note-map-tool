// Ticket 03: the Data folder — flush, Snapshots, the clash check (ADR 0006). Written before the code.
// A memory folder and a hand-moved clock stand in for the disk and time. Run: node --test scripts/test-store-folder.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lib, memoryFolder, fakeClock, openFolder, DB, snapshotsIn, openNode } from './lib/store-fixtures.mjs';
import { richMap } from './lib/rich-map.mjs';
const { emptyData } = await lib('schema.js');
const { SHEETS_MAP_APP_ID } = await lib('store/migrations.js');
const dbWrites = (f) => f.writes.filter((p) => p === DB).length;

test('an empty folder gets sheets-map.db on the first flush, not before', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock);
  assert.equal(folder.files.has(DB), false, 'opening writes nothing');
  await st.create('m', emptyData('A'));
  assert.equal(folder.files.has(DB), false, 'a save alone writes nothing');
  assert.ok((await st.flush()).ok);
  const db = openNode(folder.files.get(DB));
  assert.equal(db.all('pragma application_id')[0].application_id, SHEETS_MAP_APP_ID);
  assert.equal(db.all(`select title from maps where id = 'm'`)[0].title, 'A');
});

test('reopening the folder finds the maps', async () => {
  const folder = memoryFolder(), clock = fakeClock();
  const a = await openFolder(folder, clock); await a.create('m', richMap()); await a.flush(); await a.close();
  const b = await openFolder(folder, clock);
  assert.equal((await b.load('m')).data.title, 'Rich');
});

test('a flush with nothing changed writes nothing', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock);
  const data = richMap(), r = await st.create('m', data); await st.flush();
  const n = folder.writes.length;
  await st.save('m', structuredClone(data), r.hash);   // same content (richMap() makes new ids on every call)
  const f = await st.flush();
  assert.ok(f.ok); assert.equal(f.wrote, false);
  assert.equal(folder.writes.length, n);
});

test('several saves become one write of the file', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock);
  let h = (await st.create('m', emptyData('v0'))).hash; await st.flush();
  const n = dbWrites(folder);
  for (let i = 1; i <= 5; i++) h = (await st.save('m', emptyData('v' + i), h)).hash;
  await st.flush();
  assert.equal(dbWrites(folder) - n, 1);
});

test('with autoFlush on, saves inside flushDelay are written once, by themselves', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock, { autoFlush: true, flushDelay: 20 });
  let h = (await st.create('m', emptyData('v0'))).hash;
  for (let i = 1; i <= 3; i++) h = (await st.save('m', emptyData('v' + i), h)).hash;
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(dbWrites(folder), 1);
  assert.equal(openNode(folder.files.get(DB)).all(`select title from maps`)[0].title, 'v3');
  await st.close();
});

test('a failed write leaves the old file, keeps the change, and the next flush writes it', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock);
  const r = await st.create('m', emptyData('A')); await st.flush();
  const old = folder.files.get(DB);
  await st.save('m', emptyData('B'), r.hash);
  folder.failNextWrite();
  await assert.rejects(() => st.flush(), /disk full/);
  assert.deepEqual(folder.files.get(DB), old, 'old file intact');
  assert.equal((await st.load('m')).data.title, 'B', 'the change is still in memory');
  assert.ok((await st.flush()).wrote);
  assert.equal(openNode(folder.files.get(DB)).all(`select title from maps`)[0].title, 'B');
});

test('Snapshots: the first flush of a session, then at most one every 10 minutes', async () => {
  const folder = memoryFolder(), clock = fakeClock();
  const first = await openFolder(folder, clock); let h = (await first.create('m', emptyData('v0'))).hash; await first.flush(); await first.close();
  assert.equal(snapshotsIn(folder).length, 0, 'a brand-new file has nothing to back up');

  const st = await openFolder(folder, clock);                 // a new session
  h = (await st.save('m', emptyData('v1'), h)).hash; await st.flush();
  assert.equal(snapshotsIn(folder).length, 1, 'first flush of the session');
  clock.advance(5); h = (await st.save('m', emptyData('v2'), h)).hash; await st.flush();
  assert.equal(snapshotsIn(folder).length, 1, '5 minutes later: none');
  clock.advance(6); h = (await st.save('m', emptyData('v3'), h)).hash; await st.flush();
  assert.equal(snapshotsIn(folder).length, 2, '11 minutes after the last: one more');
  assert.ok(snapshotsIn(folder).every((p) => /^backups\/\d{8}T\d{6}\d*Z\.db$/.test(p)), snapshotsIn(folder).join());
});

test('a Snapshot is the file as it was before the flush', async () => {
  const folder = memoryFolder(), clock = fakeClock();
  const a = await openFolder(folder, clock); const h = (await a.create('m', emptyData('before'))).hash; await a.flush(); await a.close();
  const prev = folder.files.get(DB);
  const st = await openFolder(folder, clock); await st.save('m', emptyData('after'), h); await st.flush();
  assert.deepEqual(folder.files.get(snapshotsIn(folder)[0]), prev);
});

test('newest 20 Snapshots kept; pre-migrate and pre-import backups are left alone', async () => {
  const folder = memoryFolder({ 'backups/pre-import-20260101T000000Z.db': new Uint8Array([1]) }), clock = fakeClock();
  const st = await openFolder(folder, clock); let h = (await st.create('m', emptyData('v0'))).hash; await st.flush();
  for (let i = 1; i <= 25; i++) { clock.advance(11); h = (await st.save('m', emptyData('v' + i), h)).hash; await st.flush(); }
  assert.equal(snapshotsIn(folder).length, 20);
  assert.ok(folder.files.has('backups/pre-import-20260101T000000Z.db'));
});

test('listSnapshots, readSnapshot and restore work per map, and a restore can be undone', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock);
  let h = (await st.create('m', emptyData('v0'))).hash; await st.create('other', emptyData('x')); await st.flush();
  for (let i = 1; i <= 3; i++) { clock.advance(11); h = (await st.save('m', emptyData('v' + i), h)).hash; await st.flush(); }
  const snaps = await st.listSnapshots('m');
  assert.equal(snaps.length, 3);
  assert.ok(snaps.every((s, i) => i === 0 || snaps[i - 1].id > s.id), 'newest first');
  assert.ok(snaps[0].time instanceof Date && !isNaN(snaps[0].time));
  assert.equal((await st.readSnapshot('m', snaps[0].id)).title, 'v2', 'the newest Snapshot holds the state before the last flush');
  assert.equal(await st.readSnapshot('m', 'no-such-id'), null);
  assert.deepEqual(await st.listSnapshots('never-made'), []);

  const back = await st.restore('m', snaps[2].id, h);        // oldest: v0
  assert.ok(back.ok); assert.equal((await st.load('m')).data.title, 'v0');
  clock.advance(11); await st.flush();
  const after = await st.listSnapshots('m');
  assert.equal((await st.readSnapshot('m', after[0].id)).title, 'v3', 'the restore can be undone');
  assert.ok((await st.restore('m', after[0].id, 'stale')).conflict, 'restore is refused like a save');
});

test('a file changed outside the app is not overwritten without asking', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock);
  const r = await st.create('m', emptyData('mine')); await st.flush();
  const outside = await (async () => { const o = openNode(folder.files.get(DB)); o.run(`update maps set title = 'theirs'`); return o.bytes(); })();
  folder.touchFromOutside(DB, outside);
  await st.save('m', emptyData('mine 2'), r.hash);
  const f = await st.flush();
  assert.equal(f.clash, true);
  assert.deepEqual(folder.files.get(DB), outside, 'their file is untouched');

  assert.ok((await st.flush({ overwrite: true })).wrote, 'Overwrite');
  assert.equal(openNode(folder.files.get(DB)).all(`select title from maps`)[0].title, 'mine 2');

  folder.touchFromOutside(DB, outside);
  await st.reload();                                           // Reload
  assert.equal((await st.load('m')).data.title, 'theirs');
});

test('lastBackup gives the newest Snapshot time, or null', async () => {
  const folder = memoryFolder(), clock = fakeClock(), st = await openFolder(folder, clock);
  assert.equal(await st.lastBackup(), null);
  let h = (await st.create('m', emptyData('v0'))).hash; await st.flush();
  clock.advance(11); h = (await st.save('m', emptyData('v1'), h)).hash; await st.flush();
  assert.equal((await st.lastBackup()).getTime(), clock.now());
});

test('a forced save or a save marked { snapshot: true } always takes a Snapshot first, even inside 10 minutes', async () => {
  const folder = memoryFolder(), clock = fakeClock();
  const a = await openFolder(folder, clock); let h = (await a.create('m', emptyData('v0'))).hash; await a.flush(); await a.close();
  const st = await openFolder(folder, clock);
  h = (await st.save('m', emptyData('v1'), h)).hash; await st.flush();
  assert.equal(snapshotsIn(folder).length, 1, 'first flush of the session');
  clock.advance(1); h = (await st.save('m', emptyData('v2'), h)).hash; await st.flush();
  assert.equal(snapshotsIn(folder).length, 1, 'a normal save 1 minute later: none');
  clock.advance(1); h = (await st.save('m', emptyData('replaced'), 'stale', { force: true })).hash; await st.flush();
  assert.equal(snapshotsIn(folder).length, 2, 'a forced save (Overwrite) takes one');
  assert.equal((await st.readSnapshot('m', (await st.listSnapshots('m'))[0].id)).title, 'v2', 'holding the version it overwrote');
  clock.advance(1); h = (await st.save('m', emptyData('opened file'), h, { snapshot: true })).hash; await st.flush();
  assert.equal(snapshotsIn(folder).length, 3, 'replacing a map from an opened Data file takes one');
  clock.advance(1); await st.save('m', emptyData('opened file'), h, { snapshot: true }); const f = await st.flush();
  assert.equal(f.wrote, false); assert.equal(snapshotsIn(folder).length, 3, 'but never when nothing changed');
});
