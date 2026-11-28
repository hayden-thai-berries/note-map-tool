// What is sent to the AI and how its answer is checked (lib/ai-flow-core.js), with a fake provider and no network.
// These are the cases that used to live in test_ai_flow.py. Run: node --test scripts/test-ai-flow-core.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const core = await import(pathToFileURL(path.join(import.meta.dirname, '../app/src/lib/ai-flow-core.js')).href);
const { buildRequest, parseAnswer, AiError, SYSTEM, MAX_TEXT_CHARS } = core;

const KEY = 'sk-secret-123456';
const DATA = { schemaVersion: 1, removed: [{ id: 'x1', kind: 'ticket', label: 'SECRET-REMOVED-TICKET' }], links: [],
  departments: [{ id: 'd1', name: 'Finance', text: ['Pays suppliers. Contact: boss@example.com'], members: [{ id: 'm1', name: 'Secret Person', role: 'Lead', email: 'secret.person@example.com' }], sections: [{ id: 's1', title: 'Payroll', note: 'Run on Fridays, see T20261112.001' }] }],
  sheets: [{ id: 'h1', name: 'Payroll Sheet', kind: 'sheet', departmentId: 'd1', sectionId: 's1', url: 'https://secret.example/doc', docs: [{ label: 'x', url: 'https://secret.example/docs' }], owner: 'Secret Owner' }, { id: 'h2', name: 'CRM', kind: 'app' }],
  flows: [{ id: 'f1', title: 'OTHER-FLOW-TITLE', every: '', teams: [], steps: [] }], tickets: { nextId: 2, extra: {}, items: [{ id: 'T20261112.001', title: 'SECRET-TICKET-TITLE' }] } };
const GOOD = { chart: 'swimlane', reason: 'Two teams hand work over.', teams: ['Sales', 'Finance'], steps: [
  { team: 'Sales', title: 'Send quote', kind: 'start', sheet: 'crm' }, { team: 'Finance', title: 'Price OK?', kind: 'decision', waits: [{ on: 0, msg: 'quote' }] },
  { team: 'Sales', title: 'Send order', waits: [{ on: 1, msg: 'Yes' }], sheet: 'Mystery Sheet', day: 'Fri' }, { team: 'Sales', title: 'Rework quote', waits: [{ on: 1, msg: 'No' }] }],
  notes: [{ text: 'I assumed Finance approves', step: 1 }, { text: 'Who owns pricing?', step: null }] };

/* what the page does: build, "send" to the fake provider (which records it), check the reply. Returns { ok, flow | error, sent } */
function ask(reply, req, data = DATA) {
  try {
    const b = buildRequest(req, data), sent = JSON.stringify({ system: b.system, user: b.user });
    return { ok: true, sent, user: b.user, flow: parseAnswer(typeof reply === 'string' ? reply : JSON.stringify(reply), b.sheets, b.current, b.free) };
  } catch (e) { if (!(e instanceof AiError)) throw e; return { ok: false, error: e.message }; }
}

test('only the allowed text is sent, and emails and ticket ids are stripped', () => {
  const o = ask(GOOD, { title: 'Quotes', brief: 'Mail me at me@example.com about T20261113.002', draft: '- send' }); assert.ok(o.ok);
  for (const good of ['Finance', 'Pays suppliers', 'Payroll', 'Payroll Sheet', 'CRM', 'Quotes', 'Mail me']) assert.ok(o.sent.includes(good), good);
  for (const bad of ['example.com', 'secret.person', 'Secret Person', 'Secret Owner', 'secret.example', 'SECRET-TICKET-TITLE', 'T20261112.001', 'T20261113.002', 'OTHER-FLOW-TITLE', 'SECRET-REMOVED-TICKET', KEY]) assert.ok(!o.sent.includes(bad), bad);
  assert.ok(o.sent.includes('[email removed]') && o.sent.includes('[ticket]'));
});
test('a map with no data still works with no context', () => { assert.ok(ask(GOOD, { title: 't', brief: 'b' }, null).sent.includes('(none)')); });
test('a good answer is checked and normalised', () => {
  const f = ask(GOOD, { title: 't', brief: 'b' }).flow;
  assert.deepEqual(f.teams, ['Sales', 'Finance']); assert.deepEqual(f.steps.map((s) => s.kind), ['start', 'decision', null, null]);
  assert.equal(f.steps[0].sheet, 'CRM'); assert.deepEqual([f.steps[2].sheet, f.steps[2].sheetName], [null, 'Mystery Sheet']); assert.deepEqual(f.unknownSheets, ['Mystery Sheet']);
  assert.deepEqual(f.steps[2].waits, [{ on: 1, msg: 'Yes' }]); assert.equal(f.steps[2].day, 'Fri'); assert.deepEqual(f.notes[0], { text: 'I assumed Finance approves', step: 1 });
});
test('JSON in a code fence or with chatter is accepted', () => {
  for (const wrap of ['```json\n%s\n```', 'Here is your flow:\n%s\nHope it helps']) assert.ok(ask(wrap.replace('%s', JSON.stringify(GOOD)), { title: 't', brief: 'b' }).ok);
});
test('forward or bad references are dropped, not trusted', () => {
  const bad = { steps: [{ team: 'A', title: 'one', waits: [{ on: 0 }, { on: 5 }, { on: -1 }, { on: 'x' }, { on: true }] }, { team: 'A', title: 'two', waits: [{ on: 0 }, { on: 0 }] }] };
  assert.deepEqual(parseAnswer(JSON.stringify(bad), []).steps.map((s) => s.waits), [[], [{ on: 0, msg: '' }]]);
});
test('unusable answers are errors', () => {
  const many = JSON.stringify({ steps: Array.from({ length: 13 }, (_, i) => ({ team: 'T' + i, title: 'x' })) }), long = JSON.stringify({ steps: Array(41).fill({ team: 'A', title: 'x' }) });
  for (const reply of ['not json at all', '{}', '{"steps": []}', '{"steps": [{"team": "", "title": "x"}]}', '{"steps": ["a"]}', many, long]) {
    const o = ask(reply, { title: 't', brief: 'b' }); assert.ok(!o.ok, reply.slice(0, 40)); assert.ok(o.error.includes('Nothing was changed') || o.error.includes('AI'), o.error); assert.equal(o.flow, undefined);
  }
});
test('empty and too long input is refused before anything is sent', () => {
  assert.match(ask(GOOD, { brief: '  ', draft: '' }).error, /brief or a rough draft/);
  assert.match(ask(GOOD, { brief: 'x'.repeat(MAX_TEXT_CHARS + 1) }).error, /too long/);
});

const EDIT_ANSWER = { chart: 'swimlane', summary: 'Added a QA check', teams: ['Sales', 'Finance'], steps: [
  { was: 0, team: 'Sales', title: 'Send quote', kind: 'start' }, { was: 1, team: 'Finance', title: 'Price OK?', kind: 'decision', waits: [{ on: 0, msg: 'quote' }] },
  { team: 'Finance', title: 'QA check', waits: [{ on: 1, msg: 'Yes' }] }, { was: 1, team: 'Sales', title: 'dup was', waits: [{ on: 1 }] }, { was: 99, team: 'Sales', title: 'bad was' }],
  notes: [{ text: 'Who does QA?', step: 2 }] };
const CURRENT = { steps: [{ team: 'Sales', title: 'Send quote', kind: 'start', ticket: 'T20261112.001', x: 5, waits: [] }, { team: 'Finance', title: 'Price OK? mail a@b.com', kind: 'decision', note: 'see T20261113.002', waits: [{ on: 0, msg: 'quote' }, { on: 5 }] }] };

test('an edit sends the current flow and the instruction and nothing private', () => {
  const o = ask(EDIT_ANSWER, { title: 'Quotes', brief: 'Mail x@y.com', instruction: 'add a QA check after pricing, mail me@z.com', flow: CURRENT }); assert.ok(o.ok, o.error);
  for (const good of ['Send quote', 'QA check after pricing', 'Current flow', 'Payroll Sheet']) assert.ok(o.sent.includes(good), good);
  for (const bad of ['T20261112', 'T20261113', 'a@b.com', 'me@z.com', 'x@y.com', 'secret.person', 'SECRET-TICKET-TITLE', 'OTHER-FLOW-TITLE', '"x":5', KEY]) assert.ok(!o.sent.includes(bad), bad);
  assert.ok(o.sent.includes('[email removed]') && o.sent.includes('[ticket]'));
});
test('edit answers keep valid was numbers only once, and add the summary and notes', () => {
  const f = ask(EDIT_ANSWER, { title: 't', instruction: 'go', flow: CURRENT }).flow;
  assert.deepEqual(f.steps.map((s) => s.was), [0, 1, null, null, null]); assert.equal(f.summary, 'Added a QA check'); assert.equal(f.notes[0].step, 2);
});
test('an edit needs an instruction and a flow, and respects the limit', () => {
  assert.match(ask(EDIT_ANSWER, { instruction: '  ', flow: CURRENT }).error, /Type the change/);
  assert.match(ask(EDIT_ANSWER, { instruction: 'x', flow: { steps: [] } }).error, /no flow to change/);
  assert.match(ask(EDIT_ANSWER, { instruction: 'x' }).error, /no flow to change/);
  assert.match(ask(EDIT_ANSWER, { instruction: 'x'.repeat(MAX_TEXT_CHARS + 1), flow: CURRENT }).error, /too long/);
});
test('in an edit a field the AI leaves out stays absent, so it means unchanged', () => {
  const f = parseAnswer(JSON.stringify({ steps: [{ was: 0, team: 'A', title: 'x' }, { was: 1, team: 'A', title: 'y', note: 'n', kind: 'step', sheet: null }] }), [], 2).steps;
  assert.deepEqual(['kind', 'day', 'note', 'sheet', 'sheetName'].map((k) => k in f[0]), Array(5).fill(false));
  assert.deepEqual([f[1].note, f[1].kind, f[1].sheet], ['n', 'step', null]);
  const g = parseAnswer(JSON.stringify({ steps: [{ team: 'A', title: 'x' }] }), []).steps[0]; assert.deepEqual([g.note, g.kind], ['', null]);
});
test('a generate answer has no was numbers; a bad edit answer is an error', () => {
  assert.deepEqual(ask(GOOD, { title: 't', brief: 'b' }).flow.steps.map((s) => s.was), Array(4).fill(null));
  assert.equal(ask('nonsense', { instruction: 'x', flow: CURRENT }).ok, false);
});

const ENTITY = { chart: 'entity', reason: 'These are things and how they relate.', steps: [
  { title: 'Customer', lines: ['id', 'name', 'email', 'x'.repeat(200), '', 'f', 'g', 'h', 'i', 'j'], sheet: 'crm' }, { title: 'Order', lines: 'id\ntotal', waits: [{ on: 0, msg: '1 to many' }], kind: 'decision', team: 'Sales' }] };
const FREE_CURRENT = { layout: 'free', steps: [{ title: 'Customer', kind: 'step', note: 'id\nname', waits: [{ on: 1, msg: 'belongs to' }] }, { title: 'Order', waits: [{ on: 0, msg: '1 to many' }, { on: 1 }, { on: 9 }] }] };
const FREE_ANSWER = { summary: 'Added Shipment', steps: [{ was: 0, team: 'General', title: 'Customer', waits: [{ on: 1, msg: 'belongs to' }] }, { was: 1, team: 'General', title: 'Order', lines: ['id', 'total'], waits: [{ on: 0, msg: '1 to many' }, { on: 1 }] },
  { team: 'General', title: 'Shipment', lines: ['id', 'carrier'], waits: [{ on: 1, msg: '1 to 1' }, { on: 2 }, { on: 7 }] }] };

test('a free canvas keeps arrows that point forward and tells the AI it is free', () => {
  const o = ask(FREE_ANSWER, { title: 'Data', instruction: 'add a shipment entity', flow: FREE_CURRENT }); assert.ok(o.ok, o.error);
  assert.ok(o.sent.includes('FREE CANVAS') && o.user.includes('"on":1,"msg":"belongs to"') && o.user.includes('id\\nname') && !o.user.includes('"on":9'));
  const s = o.flow.steps; assert.deepEqual(s[0].waits, [{ on: 1, msg: 'belongs to' }]); assert.deepEqual(s[1].waits, [{ on: 0, msg: '1 to many' }]); assert.deepEqual(s[2].waits, [{ on: 1, msg: '1 to 1' }]); assert.deepEqual(s.map((x) => x.was), [0, 1, null]);
});
test('lines in an edit become the description, and a missing note still means unchanged', () => {
  const s = ask(FREE_ANSWER, { title: 't', instruction: 'x', flow: FREE_CURRENT }).flow.steps; assert.equal(s[1].note, 'id\ntotal'); assert.equal(s[2].note, 'id\ncarrier'); assert.ok(!('note' in s[0]));
});
test('a swimlane still refuses arrows that point forward', () => {
  const f = parseAnswer(JSON.stringify({ steps: [{ was: 0, team: 'A', title: 'x', waits: [{ on: 1 }] }, { was: 1, team: 'A', title: 'y' }] }), [], 2).steps; assert.deepEqual(f[0].waits, []);
  assert.throws(() => buildRequest({ instruction: 'x', flow: { steps: [] } }, DATA), AiError);
});
test('the prompt offers all four chart types and the entity format; each type is kept, an unknown one becomes swimlane', () => {
  for (const w of ['"swimlane"', '"flowchart"', '"waterfall"', '"entity"', '"lines"', 'relationship']) assert.ok(SYSTEM.includes(w), w);
  for (const c of ['swimlane', 'flowchart', 'waterfall', 'entity']) assert.equal(parseAnswer(JSON.stringify({ chart: c, steps: [{ team: 'A', title: 'x' }] }), []).chart, c);
  assert.equal(parseAnswer(JSON.stringify({ chart: 'pie', steps: [{ team: 'A', title: 'x' }] }), []).chart, 'swimlane');
});
test('an entity answer needs no team and keeps its lines short and few; a process answer still needs a team', () => {
  const f = parseAnswer(JSON.stringify(ENTITY), ['CRM']), [a, b] = f.steps;
  assert.deepEqual([f.chart, a.team, a.title, a.sheet, a.kind], ['entity', 'General', 'Customer', 'CRM', null]);
  assert.deepEqual(a.note.split('\n').slice(0, 3), ['id', 'name', 'email']); assert.equal(a.note.split('\n').length, 7); assert.equal(Math.max(...a.note.split('\n').map((x) => x.length)), 80);
  assert.deepEqual([b.note, b.waits, b.kind, b.team], ['id\ntotal', [{ on: 0, msg: '1 to many' }], null, 'Sales']);
  assert.throws(() => parseAnswer(JSON.stringify({ chart: 'flowchart', steps: [{ title: 'x' }] }), []), AiError);
});
