// Ticket 04: schema version on open, and opening a .db copied from another machine (ADR 0006). Written before the code.
// "Older" and "newer" are made honestly: the folder takes a `migrations` list, so a test can play an app that has one
// migration more (the file is then older) or one fewer (the file is then newer) than the file it opens.
// Run: node --test scripts/test-store-versions.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lib, memoryFolder, fakeClock, openFolder, DB, openNode } from './lib/store-fixtures.mjs';
import { richMap } from './lib/rich-map.mjs';
const { emptyData } = await lib('schema.js');
const { MIGRATIONS, SCHEMA_VERSION, SHEETS_MAP_APP_ID } = await lib('store/migrations.js');
const NEXT = [...MIGRATIONS, 'alter table maps add column colour text'];   // the app one version later
const pre = (folder, kind) => [...folder.files.keys()].filter((k) => k.startsWith(`backups/pre-${kind}-`));
const version = (bytes) => openNode(bytes).all('pragma user_version')[0].user_version;

/* a real database file holding the rich map, made by an app with these migrations */
async function fileMadeBy(migrations = MIGRATIONS, fn) {
  const folder = memoryFolder(), st = await openFolder(folder, fakeClock(), { migrations });
  await st.create('m', richMap()); await st.flush(); await st.close();
  if (!fn) return folder.files.get(DB);
  const db = openNode(folder.files.get(DB)); fn(db); return db.bytes();
}

test('SCHEMA_VERSION is the number of migrations', () => {
  assert.equal(SCHEMA_VERSION, MIGRATIONS.length);
});

test('a file from an older version is backed up untouched, then upgraded and written back', async () => {
  const old = await fileMadeBy(MIGRATIONS);
  const folder = memoryFolder({ [DB]: old }), st = await openFolder(folder, fakeClock(), { migrations: NEXT });
  const backups = pre(folder, 'migrate');
  assert.equal(backups.length, 1);
  assert.match(backups[0], new RegExp(`^backups/pre-migrate-v${SCHEMA_VERSION}-`));
  assert.deepEqual(folder.files.get(backups[0]), old, 'the backup is the old file as it was');
  assert.equal(st.readOnly, false);
  assert.equal((await st.load('m')).data.title, 'Rich');
  assert.ok((await st.flush()).wrote, 'the upgrade counts as a change');
  assert.equal(version(folder.files.get(DB)), NEXT.length);
});

test('a file from a newer version opens read-only, stays readable, and is never written', async () => {
  const newer = await fileMadeBy(NEXT);
  const folder = memoryFolder({ [DB]: newer }), st = await openFolder(folder, fakeClock());
  assert.equal(st.readOnly, true);
  const m = await st.load('m'); assert.equal(m.data.title, 'Rich');
  await assert.rejects(() => st.save('m', emptyData('x'), m.hash), /newer/);
  await assert.rejects(() => st.create('n', emptyData('x')), /newer/);
  await st.flush().catch(() => {});
  assert.deepEqual(folder.files.get(DB), newer);
  assert.equal(pre(folder, 'migrate').length, 0);
});

test('opening a copied .db replaces this machine\'s maps after backing them up', async () => {
  const theirs = await fileMadeBy();
  const folder = memoryFolder(), st = await openFolder(folder, fakeClock());
  await st.create('local-only', emptyData('L')); await st.flush();
  const mine = folder.files.get(DB);
  assert.ok((await st.openCopy(theirs)).ok);
  assert.equal(pre(folder, 'import').length, 1);
  assert.deepEqual(folder.files.get(pre(folder, 'import')[0]), mine, 'this machine\'s file is backed up first');
  assert.deepEqual(folder.files.get(DB), theirs, 'the copied file is written as it is');
  assert.deepEqual((await st.listMaps()).map((x) => x.name), ['m']);
});

test('a file that is not a Sheets Map database is refused and changes nothing', async () => {
  const folder = memoryFolder(), st = await openFolder(folder, fakeClock());
  await st.create('m', emptyData('A')); await st.flush();
  const mine = folder.files.get(DB), n = folder.files.size;
  const otherApp = (() => { const db = openNode(null); db.exec('create table x (a)'); return db.bytes(); })();
  const wrongId = await fileMadeBy(MIGRATIONS, (db) => db.exec('pragma application_id = 12345'));
  assert.notEqual(SHEETS_MAP_APP_ID, 12345);
  for (const [what, bytes] of Object.entries({ text: new TextEncoder().encode('hello'), empty: new Uint8Array(), otherApp, wrongId })) {
    await assert.rejects(() => st.openCopy(bytes), /not a Sheets Map database/, what);
    assert.deepEqual(folder.files.get(DB), mine, `${what}: file unchanged`);
    assert.equal(folder.files.size, n, `${what}: no backup taken`);
    assert.equal((await st.load('m')).data.title, 'A', `${what}: maps unchanged`);
  }
});

test('a copied file from an older version is upgraded; from a newer one, opened read-only', async () => {
  const older = await fileMadeBy(MIGRATIONS), newer = await fileMadeBy(NEXT);
  const a = await openFolder(memoryFolder(), fakeClock(), { migrations: NEXT });
  assert.ok((await a.openCopy(older)).ok); assert.equal(a.readOnly, false);
  assert.equal((await a.load('m')).data.title, 'Rich');
  const b = await openFolder(memoryFolder(), fakeClock());
  assert.ok((await b.openCopy(newer)).ok); assert.equal(b.readOnly, true);
});
