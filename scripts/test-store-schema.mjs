// Ticket 01: the SQLite schema and the node driver (ADR 0006). Written before the code.
// Run: node --test scripts/test-store-schema.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lib, openNode, freshStore } from './lib/store-fixtures.mjs';
const { migrate, SCHEMA_VERSION, SHEETS_MAP_APP_ID } = await lib('store/migrations.js');
const { KINDS } = await lib('store/columns.js');

const TABLES = ['card_docs', 'cards', 'departments', 'flow_links', 'flow_notes', 'flow_steps', 'flows', 'functions', 'links', 'maps', 'members', 'removals', 'step_arrows', 'ticket_logs', 'tickets'];
const tables = (db) => db.all(`select name from sqlite_schema where type = 'table' and name not like 'sqlite_%' order by name`).map((r) => r.name);
const cols = (db, t) => new Set(db.all(`select name from pragma_table_info(?)`, [t]).map((r) => r.name));

test('the driver opens an empty database, runs SQL and gives back its bytes', () => {
  const db = openNode(null);
  db.exec('create table t (a integer, b text)');
  assert.deepEqual(db.run('insert into t values (?, ?)', [1, 'x']), { changes: 1 });
  assert.deepEqual(db.all('select a, b from t'), [{ a: 1, b: 'x' }]);
  const bytes = db.bytes(); db.close();
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(new TextDecoder().decode(bytes.slice(0, 15)), 'SQLite format 3');
  const again = openNode(bytes);
  assert.deepEqual(again.all('select a, b from t'), [{ a: 1, b: 'x' }], 'bytes round trip');
  again.close();
});

test('migrate creates exactly the 15 tables and stamps the file as a Sheets Map database', () => {
  const db = openNode(null); migrate(db);
  assert.deepEqual(tables(db), TABLES);
  assert.equal(db.all('pragma user_version')[0].user_version, SCHEMA_VERSION);
  assert.equal(db.all('pragma application_id')[0].application_id, SHEETS_MAP_APP_ID);
  assert.ok(Number.isInteger(SHEETS_MAP_APP_ID) && SHEETS_MAP_APP_ID !== 0);
});

test('migrate is safe to run twice and leaves no Postgres-only parts', () => {
  const db = openNode(null); migrate(db); migrate(db);
  assert.deepEqual(tables(db), TABLES);
  for (const t of TABLES) assert.ok(!cols(db, t).has('user_id'), `${t}.user_id`);
});

test('foreign keys are enforced on every connection, also after reopening from bytes', () => {
  const db = openNode(null); migrate(db);
  assert.equal(db.all('pragma foreign_keys')[0].foreign_keys, 1);
  const again = openNode(db.bytes()); migrate(again);
  assert.equal(again.all('pragma foreign_keys')[0].foreign_keys, 1);
});

test('every table and column that columns.js names exists', () => {
  const db = openNode(null); migrate(db);
  const all = new Set(tables(db));
  for (const [kind, k] of Object.entries(KINDS)) {
    assert.ok(all.has(k.table), `${kind}: table ${k.table}`);
    const have = cols(db, k.table);
    for (const [field, v] of Object.entries(k.fields)) {
      if (typeof v !== 'string') continue;
      if (kind === 'removal' && v === 'removal_id') continue;           // lives on the removed Entry's own table
      for (const c of v.split('|')) {
        if (all.has(c)) continue;                                        // a child table (card_docs, flow_steps, ...)
        assert.ok(have.has(c), `${kind}.${field} -> ${k.table}.${c}`);
      }
    }
    for (const extra of [k.sort, k.pos].filter(Boolean)) assert.ok(have.has(extra), `${k.table}.${extra}`);
  }
  for (const t of ['cards', 'links', 'flows', 'flow_steps', 'flow_notes', 'flow_links', 'tickets']) assert.ok(cols(db, t).has('removal_id'), `${t}.removal_id`);
});

test('short lists must be JSON arrays; nothing else is free-form JSON', async () => {
  const { db } = await freshStore();
  db.run(`insert into maps (id, schema_version, title, base_hash) values ('m', 1, 't', 'h')`);
  db.run(`insert into departments (map_id, id, name, text, sort) values ('m', 'd1', 'D', '["a","b"]', 1)`);
  for (const bad of ['not json', '{"a":1}', '"a"']) {
    assert.throws(() => db.run(`insert into departments (map_id, id, name, text, sort) values ('m', 'd2', 'D', ?, 2)`, [bad]), undefined, bad);
  }
});

test('broken references are refused', async () => {
  const { db } = await freshStore();
  db.run(`insert into maps (id, schema_version, title, base_hash) values ('m', 1, 't', 'h')`);
  assert.throws(() => {
    db.exec('begin');
    try { db.run(`insert into links (map_id, id, from_card_id, to_card_id, label, sort) values ('m', 'l1', 'nope', 'nope2', '', 1)`); db.exec('commit'); }
    catch (e) { db.exec('rollback'); throw e; }
  }, /foreign key/i);
});
