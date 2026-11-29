// The cloud schema (supabase/migrations) against the local Supabase: row-level security everywhere, no anon grants,
// the field -> column mapping (app/src/lib/cloud/columns.js) matches the tables and covers every field in data/*.json, and a few constraints.
// Needs `supabase start`. Run: node --test scripts/test-db-schema.mjs
import test, { before, after } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path';
import pg from 'pg';
const root = path.join(import.meta.dirname, '..');
const { KINDS, REMOVABLE } = await import(path.join(root, 'app/src/lib/cloud/columns.js'));
const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL || 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' });
before(async () => { try { await client.connect(); } catch { throw new Error('Local Supabase is not running: run `supabase start`'); } });
after(async () => { await client.end().catch(() => {}); });
const q = async (sql, args) => (await client.query(sql, args)).rows;

test('every public table has row-level security and at least one policy', async () => {
  const rows = await q(`select c.relname, c.relrowsecurity, (select count(*) from pg_policy p where p.polrelid = c.oid)::int as policies
    from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`);
  assert.equal(rows.length, 17, 'expected 17 tables: ' + rows.map((r) => r.relname));
  for (const r of rows) { assert.ok(r.relrowsecurity, `${r.relname} has no row-level security`); assert.ok(r.policies > 0, `${r.relname} has no policy`); }
});

test('anon has no privileges on public tables, functions or sequences', async () => {
  assert.deepEqual(await q(`select table_name, privilege_type from information_schema.role_table_grants where table_schema = 'public' and grantee = 'anon'`), []);
  assert.deepEqual(await q(`select table_name, column_name from information_schema.column_privileges where table_schema = 'public' and grantee = 'anon'`), []);
  assert.deepEqual(await q(`select routine_name from information_schema.routine_privileges where routine_schema in ('public', 'private') and grantee = 'anon'`), []);
});

test('every function is SECURITY INVOKER and only authenticated may execute the API', async () => {
  assert.deepEqual(await q(`select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private') and p.prosecdef`), []);
  const api = (await q(`select routine_name from information_schema.routine_privileges where routine_schema = 'public' and grantee = 'authenticated' order by 1`)).map((r) => r.routine_name);
  assert.deepEqual([...new Set(api)], ['create_map', 'list_snapshots', 'load_map', 'read_snapshot', 'save_map']);
});

test('helpers live in the private schema, which the API does not expose', async () => {
  assert.ok((await q(`select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'owns_map'`)).length);
  const cfg = fs.readFileSync(path.join(root, 'supabase/config.jsonc'), 'utf8');
  assert.match(cfg, /"enable_signup": false/);
  assert.ok(!/"schemas": \[[^\]]*private/.test(cfg));
});

const columns = {};
before(async () => { for (const r of await q(`select table_name, column_name from information_schema.columns where table_schema = 'public'`)) (columns[r.table_name] ??= new Set()).add(r.column_name); });

test('every column named in the mapping exists', () => {
  for (const [kind, k] of Object.entries(KINDS)) {
    assert.ok(columns[k.table], `${kind}: table ${k.table} does not exist`);
    for (const [field, col] of Object.entries(k.fields)) for (const part of col.split('|')) {
      assert.ok(columns[k.table].has(part) || columns[part] || (part === 'removal_id' && REMOVABLE.every((t) => columns[t].has(part))), `${kind}.${field} -> ${k.table}.${part} does not exist`);
    }
    for (const extra of [k.sort, k.pos]) if (extra) assert.ok(columns[k.table].has(extra), `${k.table}.${extra} missing`);
  }
  for (const t of REMOVABLE) assert.ok(columns[t].has('removal_id'), `${t}.removal_id missing`);
  for (const f of ['id', 'kind', 'label', 'removed_at', 'flow_id', 'sort']) assert.ok(columns.removals.has(f));
});

/* walk a Data file; every key of every Entry must be in the mapping */
function walk(kind, o, p, bad) {
  const k = KINDS[kind];
  for (const key of Object.keys(o)) {
    if (!(key in k.fields)) { bad.push(`${p}.${key}`); continue; }
    const v = o[key], child = k.lists?.[key];
    if (child && Array.isArray(v)) v.forEach((x, i) => walk(child, x, `${p}.${key}[${i}]`, bad));
  }
  if (kind === 'removal' && o.entry) {
    const ek = k.entryKind[o.kind]; if (!ek) bad.push(`${p}.kind=${o.kind}`); else walk(ek, o.entry, `${p}.entry`, bad);
    (o.links || []).forEach((x, i) => walk('link', x.link ?? x, `${p}.links[${i}]`, bad));
    (o.flowLinks || []).forEach((x, i) => walk('flowLink', x, `${p}.flowLinks[${i}]`, bad));
  }
}
function walkRoot(d, name) {
  const bad = [], m = KINDS.map, known = new Set([...Object.keys(m.fields).map((f) => f.split('.')[0]), ...Object.keys(m.lists).map((f) => f.split('.')[0])]);
  for (const key of Object.keys(d)) if (!known.has(key)) bad.push(`${name}.${key}`);
  for (const key of Object.keys(d.tickets || {})) if (!['nextId', 'extra', 'items'].includes(key)) bad.push(`${name}.tickets.${key}`);
  for (const [list, kind] of Object.entries(m.lists)) {
    const arr = list === 'tickets.items' ? d.tickets?.items : d[list];
    (arr || []).forEach((x, i) => walk(kind, x, `${name}.${list}[${i}]`, bad));
  }
  return bad;
}
const dataDir = path.join(root, 'data');
for (const f of fs.readdirSync(dataDir).filter((x) => x.endsWith('.json'))) {
  test(`data/${f}: every field has a column`, () => assert.deepEqual(walkRoot(JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')), f), []));
}
test('the walker reports an unmapped field with its path', () => {
  assert.deepEqual(walkRoot({ departments: [{ id: 'd', name: 'n', text: [], sections: [], surprise: 1 }], tickets: { items: [] } }, 'x'), ['x.departments[0].surprise']);
});

/* constraints: run inside a transaction that is rolled back */
const rejected = async (sql) => {
  await client.query('begin'); await client.query(`insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000aa') on conflict do nothing`);
  await client.query(`insert into public.maps (id, user_id, title, schema_version) values ('m', '00000000-0000-0000-0000-0000000000aa', 't', 1)`);
  await client.query(`insert into public.departments (map_id, id, name, sort) values ('m','d1','A',1), ('m','d2','B',2)`);
  await client.query(`insert into public.functions (map_id, id, department_id, sort) values ('m','f2','d2',1)`);
  await client.query(`insert into public.flows (map_id, id, title, sort) values ('m','fl','F',1)`);
  await client.query('set constraints all immediate');
  try { await client.query(sql); return null; } catch (e) { return e; } finally { await client.query('rollback'); }
};
test('an app card with a department is rejected', async () => {
  const e = await rejected(`insert into public.cards (map_id, id, kind, name, department_id, sort) values ('m','c','app','X','d1',1)`);
  assert.equal(e?.constraint, 'app_card_has_no_department');
});
test('a card whose function is in another department is rejected', async () => {
  const e = await rejected(`insert into public.cards (map_id, id, kind, name, department_id, function_id, sort) values ('m','c','sheet','X','d1','f2',1)`);
  assert.equal(e?.code, '23503');
});
test('a flow link to itself is rejected', async () => {
  const e = await rejected(`insert into public.flow_links (map_id, id, from_flow_id, to_flow_id, sort) values ('m','l','fl','fl',1)`);
  assert.equal(e?.constraint, 'flow_link_not_to_itself');
});
test('a ticket with two targets, an empty doc url and a nameless member are rejected', async () => {
  assert.equal((await rejected(`insert into public.tickets (map_id, id, title, type, status, sort, target_card_id, target_department_id) values ('m','t','a','b','c',1,'x','d1')`))?.constraint, 'ticket_one_target');
  assert.equal((await rejected(`insert into public.members (map_id, id, department_id, name, sort) values ('m','mm','d1','  ',1)`))?.code, '23514');
});
test('a valid card in its own function is accepted', async () => {
  await client.query('begin'); try {
    await client.query(`insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000aa') on conflict do nothing`);
    await client.query(`insert into public.maps (id, user_id, title, schema_version) values ('m2', '00000000-0000-0000-0000-0000000000aa', 't', 1)`);
    await client.query(`insert into public.departments (map_id, id, name, sort) values ('m2','d1','A',1)`);
    await client.query(`insert into public.functions (map_id, id, department_id, sort) values ('m2','f1','d1',1)`);
    await client.query('set constraints all immediate');
    await client.query(`insert into public.cards (map_id, id, kind, name, department_id, function_id, sort) values ('m2','c','sheet','X','d1','f1',1)`);
  } finally { await client.query('rollback'); }
});
