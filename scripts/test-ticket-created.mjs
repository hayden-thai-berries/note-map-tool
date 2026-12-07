// Change a ticket's creation date: the date is part of its id, so the id changes and everything follows it.
// Written before the code. Run: node --test scripts/test-ticket-created.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const lib = (f) => import(pathToFileURL(path.join(import.meta.dirname, '../app/src/lib', f)).href);
const ops = await lib('ops.js'), { validate, emptyData } = await lib('schema.js');

const withTickets = (...items) => { const d = emptyData('T'); items.forEach((t, i) => d.tickets.items.push({ title: 't' + i, status: 'todo', owner: '', sort: (i + 1) * ops.STEP, ...t })); return d; };

test('the id takes the new date and the next free number for that day; the old id is remembered', () => {
  const d = withTickets({ id: 'T20261208.001', type: 'ticket' }, { id: 'T20261201.001', type: 'ticket' }, { id: 'T20261201.002', type: 'ticket' });
  assert.equal(ops.changeCreatedDate(d, 'T20261208.001', '2026-12-01'), 'T20261201.003');
  const t = d.tickets.items[0];
  assert.equal(t.id, 'T20261201.003'); assert.deepEqual(t.formerIds, ['T20261208.001']);
  assert.deepEqual(validate(d), []);
});

test('an empty day starts at .001, and the type letter stays', () => {
  const d = withTickets({ id: 'P20261115.001', type: 'project' });
  assert.equal(ops.changeCreatedDate(d, 'P20261115.001', '2026-11-10'), 'P20261110.001');
});

test('numbers used in Removed or as former ids are never handed out again', () => {
  const d = withTickets({ id: 'T20261208.001', type: 'ticket' }, { id: 'X1', type: 'ticket', formerIds: ['T20261201.001'] });
  d.removed.push({ id: 'x1', kind: 'ticket', label: 'gone', removedAt: 'n', entry: { id: 'T20261201.002', title: 'gone', type: 'ticket', status: 'todo', sort: 9e6 } });
  assert.equal(ops.changeCreatedDate(d, 'T20261208.001', '2026-12-01'), 'T20261201.003');
});

test('project items, flow steps and steps in Removed follow the new id', () => {
  const d = withTickets({ id: 'P20261115.001', type: 'project' }, { id: 'T20261116.001', type: 'ticket', project: 'P20261115.001' });
  d.flows.push({ id: 'f1', title: 'F', sort: ops.STEP, teams: [], steps: [{ id: 's1', sort: ops.STEP, team: 'a', title: 'x', ticket: 'P20261115.001' }] });
  d.removed.push({ id: 'x2', kind: 'step', flowId: 'f1', label: 's', removedAt: 'n', entry: { id: 's2', sort: 2 * ops.STEP, team: 'a', title: 'y', ticket: 'P20261115.001' } });
  const to = ops.changeCreatedDate(d, 'P20261115.001', '2026-11-10');
  assert.equal(d.tickets.items[1].project, to); assert.equal(d.flows[0].steps[0].ticket, to); assert.equal(d.removed[0].entry.ticket, to);
});

test('the same date changes nothing', () => {
  const d = withTickets({ id: 'T20261208.004', type: 'ticket' });
  assert.equal(ops.changeCreatedDate(d, 'T20261208.004', '2026-12-08'), 'T20261208.004');
  assert.equal(d.tickets.items[0].formerIds, undefined);
});

test('time logs keep their own dates', () => {
  const d = withTickets({ id: 'T20261208.001', type: 'ticket', log: [{ date: '2026-12-08', hours: 1, note: '' }] });
  ops.changeCreatedDate(d, 'T20261208.001', '2026-12-01');
  assert.deepEqual(d.tickets.items[0].log, [{ date: '2026-12-08', hours: 1, note: '' }]);
});

test('a date in the future, a malformed date, an old-style id or a missing ticket is refused and nothing changes', () => {
  const d = withTickets({ id: 'T20261208.001', type: 'ticket' }, { id: 'T-7', type: 'ticket' }), before = structuredClone(d);
  assert.throws(() => ops.changeCreatedDate(d, 'T20261208.001', '2999-01-01'), /future/i);
  assert.throws(() => ops.changeCreatedDate(d, 'T20261208.001', '1 Dec'), /date/i);
  assert.throws(() => ops.changeCreatedDate(d, 'T20261208.001', '2026-02-30'), /date/i);
  assert.throws(() => ops.changeCreatedDate(d, 'T-7', '2026-12-01'), /creation date/i);
  assert.throws(() => ops.changeCreatedDate(d, 'nope', '2026-12-01'), /no longer exists/);
  assert.deepEqual(d, before);
});

test('createdOn reads the date out of the id; old-style ids have none', () => {
  assert.equal(ops.createdOn({ id: 'F20261110.002' }), '2026-11-10');
  assert.equal(ops.createdOn({ id: 'T-7' }), null);
});

test('planCreatedDate says what would happen without changing anything', () => {
  const d = withTickets({ id: 'P20261115.001', type: 'project' }, { id: 'T20261116.001', type: 'ticket', project: 'P20261115.001' }, { id: 'P20261110.001', type: 'project' });
  d.flows.push({ id: 'f1', title: 'F', sort: ops.STEP, teams: [], steps: [{ id: 's1', sort: ops.STEP, team: 'a', title: 'x', ticket: 'P20261115.001' }] });
  const before = structuredClone(d);
  assert.deepEqual(ops.planCreatedDate(d, 'P20261115.001', '2026-11-10'), { from: 'P20261115.001', to: 'P20261110.002', kids: 1, steps: 1 });
  assert.deepEqual(d, before);
  assert.throws(() => ops.planCreatedDate(d, 'P20261115.001', '2999-01-01'), /future/i);
});
