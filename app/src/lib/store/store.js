/* The local store (ADR 0006): a Data file in and out of the SQLite tables, writing only the rows that changed.
 * Browser-safe: no Node imports. `driver` is { exec, all, run -> { changes }, bytes, close }; it may be synchronous,
 * every method here is async. Snapshots are not handled here (folder.js, ticket 03). */
import { KINDS } from './columns.js';
import { dataText, isDataFile, sha256, validName } from '../platform/common.js';

/* table -> primary key columns after map_id; the order is parents first (inserts), reversed for deletes */
const TABLES = {
  departments: ['id'], members: ['id'], functions: ['id'], removals: ['id'], cards: ['id'], card_docs: ['card_id', 'pos'],
  links: ['id'], flows: ['id'], flow_steps: ['id'], step_arrows: ['step_id', 'dir', 'pos'], flow_notes: ['id'],
  flow_links: ['id'], tickets: ['id'], ticket_logs: ['ticket_id', 'pos'],
};
const ORDER = Object.keys(TABLES);
/* columns that hold a JSON array; a missing one is '[]' when the column is NOT NULL, NULL otherwise */
const JSON_COLS = { departments: { text: 1 }, cards: { details: 1, used_by: 0 }, flows: { teams: 1, unreadable: 1 }, tickets: { former_ids: 0 } };

const fail = (m) => { throw new Error(m); };
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/* ---------------------------------------------------------------- field check */
function allowed(kind, extra = []) {
  const k = KINDS[kind];
  return new Set([...Object.keys(k.fields), ...extra]);
}
function checkObj(o, set, what) {
  if (!isObj(o)) fail(`every ${what} must be an object`);
  for (const key of Object.keys(o)) if (!set.has(key)) fail(`unknown field "${key}" in ${what}: it has no column`);
}
function checkList(l, what, each) {
  if (l == null) return;
  if (!Array.isArray(l)) fail(`${what} must be a list`);
  l.forEach(each);
}
function checkCard(c) { checkObj(c, allowed('card'), 'sheet'); checkList(c.docs, 'docs', (d) => checkObj(d, allowed('cardDoc'), 'documentation link')); }
function checkStep(s) {
  checkObj(s, allowed('step'), 'step');
  for (const dir of ['triggers', 'backs']) checkList(s[dir], dir, (a) => checkObj(a, allowed('arrow'), dir === 'triggers' ? 'trigger' : 'back'));
}
function checkFlow(f) {
  checkObj(f, allowed('flow'), 'flow');
  checkList(f.steps, 'steps', checkStep);
  checkList(f.notes, 'notes', (n) => checkObj(n, allowed('flowNote'), 'note'));
}
function checkTicket(t) { checkObj(t, allowed('ticket'), 'ticket'); checkList(t.log, 'log', (g) => checkObj(g, allowed('ticketLog'), 'ticket log entry')); }
function checkAll(d) {
  checkObj(d, new Set(['schemaVersion', 'title', 'departments', 'sheets', 'links', 'flows', 'flowLinks', 'tickets', 'removed', 'meta']), 'map');
  checkObj(d.tickets, new Set(['nextId', 'extra', 'items']), 'tickets');
  checkList(d.departments, 'departments', (e) => {
    checkObj(e, allowed('department'), 'department');
    checkList(e.members, 'members', (m) => checkObj(m, allowed('member'), 'member'));
    checkList(e.sections, 'sections', (s) => checkObj(s, allowed('function'), 'section'));
  });
  checkList(d.sheets, 'sheets', checkCard);
  checkList(d.links, 'links', (l) => checkObj(l, allowed('link'), 'link'));
  checkList(d.flows, 'flows', checkFlow);
  checkList(d.flowLinks, 'flowLinks', (l) => checkObj(l, allowed('flowLink'), 'flow connection'));
  checkList(d.tickets.items, 'tickets', checkTicket);
  checkList(d.removed, 'removed', (r) => {
    checkObj(r, allowed('removal'), 'removed record');
    if (!isObj(r.entry)) fail(`removed record ${r.id} has no entry`);
    const kind = KINDS.removal.entryKind[r.kind];
    if (!kind) fail(`unknown removed kind "${r.kind}"`);
    ({ card: checkCard, link: (l) => checkObj(l, allowed('link'), 'link'), ticket: checkTicket, flow: checkFlow, flowLink: (l) => checkObj(l, allowed('flowLink'), 'flow connection'),
      step: checkStep, flowNote: (n) => checkObj(n, allowed('flowNote'), 'note') })[kind](r.entry);
    checkList(r.links, 'bundled links', (x) => { checkObj(x, new Set(['link']), 'bundled link'); checkObj(x.link, allowed('link'), 'link'); });
    checkList(r.flowLinks, 'bundled flow connections', (l) => checkObj(l, allowed('flowLink'), 'flow connection'));
  });
}

/* free canvas: every live step has a position and a size of at least 20 */
function checkFree(d) {
  for (const f of d.flows) {
    if (f.layout !== 'free') continue;
    for (const s of f.steps || []) {
      const ok = Number.isFinite(s.x) && Number.isFinite(s.y) && s.w >= 20 && s.h >= 20;
      if (!ok) fail(`step ${s.id} on a free canvas has no position or size`);
    }
  }
}

/* ---------------------------------------------------------------- Data file -> rows */
const plain = (kind) => {
  const k = KINDS[kind], out = [];
  for (const [field, col] of Object.entries(k.fields)) {
    if (k.lists?.[field] || typeof col !== 'string' || col.includes('.') || col.includes('|')) continue;
    if (kind === 'removal' && col === 'removal_id') continue;
    out.push([field, col]);
  }
  return out;
};
const PLAIN = Object.fromEntries(Object.keys(KINDS).filter((k) => k !== 'map').map((k) => [k, plain(k)]));

function scalars(kind, o) {
  const table = KINDS[kind].table, row = {};
  for (const [field, col] of PLAIN[kind]) {
    let v = o[field];
    if (v === undefined) v = null;
    const j = JSON_COLS[table]?.[col];
    if (j !== undefined) v = v == null ? (j ? '[]' : null) : JSON.stringify(v);
    else if (col === 'standalone' && v != null) v = v ? 1 : 0;
    else if (typeof v === 'boolean') v = v ? 1 : 0;
    row[col] = v;
  }
  return row;
}

function buildRows(name, d) {
  const rows = new Map();
  const put = (table, row) => {
    row = { map_id: name, ...row };
    rows.set(table + JSON.stringify(TABLES[table].map((c) => row[c]).concat(name)), { table, row });
  };
  const cardIds = new Set(d.sheets.map((c) => c.id));
  for (const r of d.removed) if ((r.kind === 'sheet' || r.kind === 'app') && isObj(r.entry)) cardIds.add(r.entry.id);
  const deptIds = new Set(d.departments.map((x) => x.id));

  const putCard = (c, removal) => {
    put('cards', { ...scalars('card', c), owner_member_id: null, removal_id: removal });
    (c.docs || []).forEach((x, i) => put('card_docs', { card_id: c.id, pos: i, ...scalars('cardDoc', x) }));
  };
  const putLink = (l, removal) => put('links', { ...scalars('link', l), removal_id: removal });
  const putStep = (s, flowId, removal) => {
    put('flow_steps', { ...scalars('step', s), flow_id: flowId, removal_id: removal });
    for (const [field, dir] of Object.entries(KINDS.arrow.dir)) {
      (s[field] || []).forEach((a, i) => put('step_arrows', { step_id: s.id, dir, pos: i, ...scalars('arrow', a) }));
    }
  };
  const putNote = (n, flowId, removal) => put('flow_notes', { ...scalars('flowNote', n), flow_id: flowId, removal_id: removal });
  const putFlow = (f, removal) => {
    put('flows', { ...scalars('flow', f), removal_id: removal });
    (f.steps || []).forEach((s) => putStep(s, f.id, null));
    (f.notes || []).forEach((n) => putNote(n, f.id, null));
  };
  const putFlowLink = (l, removal) => put('flow_links', { ...scalars('flowLink', l), removal_id: removal });
  const putTicket = (t, removal) => {
    const isDept = t.targetId != null && deptIds.has(t.targetId) && !cardIds.has(t.targetId);
    put('tickets', { ...scalars('ticket', t), target_card_id: t.targetId != null && !isDept ? t.targetId : null,
      target_department_id: isDept ? t.targetId : null, removal_id: removal });
    (t.log || []).forEach((g, i) => {
      const row = { ticket_id: t.id, pos: i, ...scalars('ticketLog', g) };
      for (const c of ['start_time', 'end_time']) if (row[c] == null) delete row[c]; /* an hours-only entry leaves them out, so a file from before blocks still takes it */
      put('ticket_logs', row);
    });
  };

  d.departments.forEach((dep, i) => {
    put('departments', { ...scalars('department', dep), sort: i + 1 });
    (dep.members || []).forEach((m, k) => put('members', { ...scalars('member', m), department_id: dep.id, sort: k + 1 }));
    (dep.sections || []).forEach((s, k) => put('functions', { ...scalars('function', s), department_id: dep.id, sort: k + 1 }));
  });
  d.sheets.forEach((c) => putCard(c, null));
  d.links.forEach((l) => putLink(l, null));
  d.flows.forEach((f) => putFlow(f, null));
  (d.flowLinks || []).forEach((l) => putFlowLink(l, null));
  d.tickets.items.forEach((t) => putTicket(t, null));
  d.removed.forEach((r, i) => {
    put('removals', { ...scalars('removal', r), sort: i + 1 });
    const e = r.entry;
    if (r.kind === 'sheet' || r.kind === 'app') { putCard(e, r.id); (r.links || []).forEach((x) => putLink(x.link, r.id)); }
    else if (r.kind === 'link') putLink(e, r.id);
    else if (r.kind === 'ticket') putTicket(e, r.id);
    else if (r.kind === 'flow') { putFlow(e, r.id); (r.flowLinks || []).forEach((l) => putFlowLink(l, r.id)); }
    else if (r.kind === 'flowlink') putFlowLink(e, r.id);
    else if (r.kind === 'step') putStep(e, r.flowId, r.id);
    else if (r.kind === 'note') putNote(e, r.flowId, r.id);
  });
  return rows;
}

/* The Data file exactly as load() will return it: the rows of `d`, read back through the same code. Its text is what is hashed,
 * so the hash does not depend on key order or empty optional lists in what the caller passed. */
function normalised(want, d) {
  const t = Object.fromEntries(ORDER.map((table) => [table, []]));
  for (const { table, row } of want.values()) t[table].push(row);
  return buildData(mapRow(d, null), t);
}

function mapRow(d, hash) {
  return {
    title: d.title, schema_version: d.schemaVersion, ticket_next_id: d.tickets.nextId ?? 1,
    ticket_extra: JSON.stringify(d.tickets.extra ?? {}), meta: JSON.stringify(d.meta ?? {}), base_hash: hash,
  };
}

/* ---------------------------------------------------------------- rows -> Data file */
function readTables(db, name) {
  const t = {};
  for (const table of ORDER) t[table] = db.all(`SELECT * FROM ${table} WHERE map_id = ? ORDER BY rowid`, [name]);
  return t;
}

/* an Entry from a row: every always-present field, null when empty; optional fields left out when null */
function entryOf(kind, row) {
  const k = KINDS[kind], table = k.table, o = {};
  for (const [field, col] of PLAIN[kind]) {
    if (kind !== 'removal' && col === 'removal_id') continue;
    let v = row[col];
    if (v == null) { if (!(k.optional || []).includes(field)) o[field] = null; continue; }
    if (JSON_COLS[table]?.[col] !== undefined) v = JSON.parse(v);
    else if (col === 'standalone') v = v === 1 || v === true;
    o[field] = v;
  }
  return o;
}

function buildData(map, t) {
  const by = (rows, ...cols) => {
    const g = new Map();
    for (const r of rows) { const key = JSON.stringify(cols.map((c) => r[c])); if (!g.has(key)) g.set(key, []); g.get(key).push(r); }
    return (r) => g.get(JSON.stringify(cols.map((c) => r[c]))) || [];
  };
  const sorted = (rows, col = 'sort') => [...rows].sort((a, b) => a[col] - b[col]);   // stable: ties keep row order
  const docsOf = by(sorted(t.card_docs, 'pos'), 'card_id');
  const arrowsOf = by(sorted(t.step_arrows, 'pos'), 'step_id', 'dir');
  const logsOf = by(sorted(t.ticket_logs, 'pos'), 'ticket_id');
  const stepsOf = by(sorted(t.flow_steps), 'flow_id'), notesOf = by(sorted(t.flow_notes), 'flow_id');
  const live = (rows) => sorted(rows).filter((r) => r.removal_id == null);
  const taggedWith = (rows, id) => sorted(rows).filter((r) => r.removal_id === id);

  const card = (r) => {
    const o = entryOf('card', r), docs = docsOf({ card_id: r.id });
    if (docs.length) o.docs = docs.map((x) => entryOf('cardDoc', x));
    return o;
  };
  const link = (r) => entryOf('link', r);
  const step = (r) => {
    const o = entryOf('step', r);
    for (const [field, dir] of Object.entries(KINDS.arrow.dir)) o[field] = arrowsOf({ step_id: r.id, dir }).map((a) => entryOf('arrow', a));
    return o;
  };
  const note = (r) => entryOf('flowNote', r);
  const flow = (r) => {
    const o = entryOf('flow', r);
    o.steps = stepsOf({ flow_id: r.id }).filter((s) => s.removal_id == null).map(step);
    const notes = notesOf({ flow_id: r.id }).filter((n) => n.removal_id == null);
    if (notes.length) o.notes = notes.map(note);
    return o;
  };
  const flowLink = (r) => entryOf('flowLink', r);
  const ticket = (r) => {
    const o = entryOf('ticket', r), target = r.target_card_id ?? r.target_department_id;
    if (target != null) o.targetId = target;
    const log = logsOf({ ticket_id: r.id });
    if (log.length) o.log = log.map((x) => entryOf('ticketLog', x));
    return o;
  };
  const removal = (r) => {
    const o = entryOf('removal', r), one = (rows, f) => { const x = taggedWith(rows, r.id)[0]; return x ? f(x) : null; };
    if (r.kind === 'sheet' || r.kind === 'app') { o.entry = one(t.cards, card); o.links = taggedWith(t.links, r.id).map((l) => ({ link: link(l) })); }
    else if (r.kind === 'link') o.entry = one(t.links, link);
    else if (r.kind === 'ticket') o.entry = one(t.tickets, ticket);
    else if (r.kind === 'flow') {
      o.entry = one(t.flows, flow);
      const fl = taggedWith(t.flow_links, r.id);
      if (fl.length) o.flowLinks = fl.map(flowLink);
    }
    else if (r.kind === 'flowlink') o.entry = one(t.flow_links, flowLink);
    else if (r.kind === 'step') o.entry = one(t.flow_steps, step);
    else if (r.kind === 'note') o.entry = one(t.flow_notes, note);
    return o;
  };
  const fls = live(t.flow_links);
  const data = {
    schemaVersion: map.schema_version, title: map.title,
    departments: sorted(t.departments).map((r) => {
      const o = entryOf('department', r);
      const mem = sorted(t.members).filter((m) => m.department_id === r.id);
      if (mem.length) o.members = mem.map((m) => entryOf('member', m));
      o.sections = sorted(t.functions).filter((f) => f.department_id === r.id).map((f) => entryOf('function', f));
      return o;
    }),
    sheets: live(t.cards).map(card), links: live(t.links).map(link), flows: live(t.flows).map(flow),
    tickets: { nextId: map.ticket_next_id, extra: JSON.parse(map.ticket_extra), items: live(t.tickets).map(ticket) },
    removed: sorted(t.removals).map(removal), meta: JSON.parse(map.meta),
  };
  if (fls.length) data.flowLinks = fls.map(flowLink);
  return data;
}

/* ---------------------------------------------------------------- the store */
export function openStore(db) {
  const badName = (name) => { if (!validName(name)) throw new Error(`"${name}" is not a valid map name.`); };
  const badData = (d) => { if (!isDataFile(d)) throw new Error('That is not a map data file.'); checkAll(d); checkFree(d); };
  const mapOf = (name) => db.all('SELECT * FROM maps WHERE id = ?', [name])[0];

  function inTransaction(fn) {
    db.exec('BEGIN');
    try { const r = fn(); db.exec('COMMIT'); return r; }
    catch (e) { try { db.exec('ROLLBACK'); } catch { /* no transaction left */ } throw e; }
  }
  const insert = (table, row) => {
    const cols = Object.keys(row);
    db.run(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, cols.map((c) => row[c]));
  };
  const setMap = (name, d, hash) => {
    const m = mapRow(d, hash), cols = Object.keys(m);
    db.run(`UPDATE maps SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, [...cols.map((c) => m[c]), name]);
  };

  /* write only the difference between the stored rows and the rows of `d`: updates, then deletes (children first), then inserts */
  function writeDiff(name, want, d, hash) {
    const have = new Map();
    const cur = readTables(db, name);
    for (const table of ORDER) for (const r of cur[table]) have.set(table + JSON.stringify(TABLES[table].map((c) => r[c]).concat(name)), { table, row: r });
    const upd = [], del = [], ins = [];
    for (const [key, w] of want) {
      const h = have.get(key);
      if (!h) { ins.push(w); continue; }
      const changed = Object.keys(w.row).filter((c) => !Object.is(w.row[c], h.row[c]));
      if (changed.length) upd.push({ table: w.table, row: w.row, changed });
    }
    for (const [key, h] of have) if (!want.has(key)) del.push(h);
    for (const u of upd) {
      const where = ['map_id', ...TABLES[u.table]];
      db.run(`UPDATE ${u.table} SET ${u.changed.map((c) => `${c} = ?`).join(', ')} WHERE ${where.map((c) => `${c} = ?`).join(' AND ')}`,
        [...u.changed.map((c) => u.row[c]), ...where.map((c) => u.row[c])]);
    }
    for (const x of del.sort((a, b) => ORDER.indexOf(b.table) - ORDER.indexOf(a.table))) {
      const where = ['map_id', ...TABLES[x.table]];
      db.run(`DELETE FROM ${x.table} WHERE ${where.map((c) => `${c} = ?`).join(' AND ')}`, where.map((c) => x.row[c]));
    }
    for (const x of ins.sort((a, b) => ORDER.indexOf(a.table) - ORDER.indexOf(b.table))) insert(x.table, x.row);
    setMap(name, d, hash);
  }

  return {
    async listMaps() {
      return db.all('SELECT id FROM maps ORDER BY id').map((r) => ({ name: r.id, hasData: true })).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    },

    async load(name) {
      if (!validName(name)) return null;
      const m = mapOf(name);
      if (!m) return null;
      return { data: buildData(m, readTables(db, name)), hash: m.base_hash };
    },

    async create(name, data) {
      badName(name); badData(data);
      const want = buildRows(name, data), hash = await sha256(dataText(normalised(want, data)));
      return inTransaction(() => {
        if (mapOf(name)) return { conflict: true };
        insert('maps', { id: name, ...mapRow(data, hash) });
        writeDiff(name, want, data, hash);
        return { ok: true, hash };
      });
    },

    async save(name, data, baseHash, { force = false } = {}) {
      badName(name); badData(data);
      const want = buildRows(name, data), hash = await sha256(dataText(normalised(want, data)));
      return inTransaction(() => {
        const m = mapOf(name);
        if (!m) throw new Error('That map does not exist.');
        if (baseHash == null || (!force && baseHash !== m.base_hash)) return { conflict: true };
        if (hash === m.base_hash) return { ok: true, hash, unchanged: true };
        writeDiff(name, want, data, hash);
        return { ok: true, hash };
      });
    },
  };
}
