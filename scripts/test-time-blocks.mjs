// Time blocks: a log entry with a start and end time in 15-minute steps; edit, re-date, move and delete it.
// Old hours-only entries stay valid. Written before the code. Run: node --test scripts/test-time-blocks.mjs
import test from 'node:test'; import assert from 'node:assert/strict';
import { lib, memoryFolder, fakeClock, openFolder } from './lib/store-fixtures.mjs';
const ops = await lib('ops.js'), { validate, emptyData } = await lib('schema.js');
const { canonical } = await lib('store/canonical.js');

const withTickets = (...items) => { const d = emptyData('T'); items.forEach((t, i) => d.tickets.items.push({ title: 't' + i, status: 'todo', owner: '', updated: '2026-12-01', sort: (i + 1) * ops.STEP, ...t })); return d; };
const A = 'T20261201.001', B = 'T20261202.001';
const two = () => withTickets({ id: A, type: 'ticket' }, { id: B, type: 'ticket' });
const logOf = (d, id) => d.tickets.items.find((t) => t.id === id).log;

test('a block stores date, start, end, note and the hours worked out from them', () => {
  const d = two();
  ops.addLog(d, A, { date: '2026-12-08', start: '09:00', end: '10:15', note: 'dry run' });
  assert.deepEqual(logOf(d, A), [{ date: '2026-12-08', start: '09:00', end: '10:15', hours: 1.25, note: 'dry run' }]);
  assert.deepEqual(validate(d), []);
});

test('a block may end at midnight (24:00)', () => {
  const d = two(); ops.addLog(d, A, { date: '2026-12-08', start: '23:00', end: '24:00' });
  assert.equal(logOf(d, A)[0].hours, 1);
});

test('times off the 15-minute grid, end not after start, or outside the day are refused', () => {
  const d = two(), before = structuredClone(d);
  for (const [start, end, why] of [['09:10', '10:00', /15/], ['09:00', '10:05', /15/], ['10:00', '10:00', /after/], ['11:00', '10:00', /after/], ['23:00', '24:15', /time/i], ['9:00', '10:00', /time/i], ['', '10:00', /time/i]]) {
    assert.throws(() => ops.addLog(d, A, { date: '2026-12-08', start, end }), why, `${start}-${end}`);
  }
  assert.throws(() => ops.addLog(d, A, { date: '8/12/2026', start: '09:00', end: '10:00' }), /date/i);
  assert.deepEqual(d, before);
});

test('the hours-only form still works (old entries and imports)', () => {
  const d = two(); ops.addLog(d, A, { date: '2026-11-20', hours: 0.75, note: 'first look' });
  assert.deepEqual(logOf(d, A), [{ date: '2026-11-20', hours: 0.75, note: 'first look' }]);
  assert.deepEqual(validate(d), []);
});

test('updateLog changes date, times and note, and works the hours out again', () => {
  const d = two(); ops.addLog(d, A, { date: '2026-12-08', start: '12:30', end: '14:00', note: 'call' });
  ops.updateLog(d, A, 0, { date: '2026-12-07', start: '13:00', end: '15:00', note: 'webhook' });
  assert.deepEqual(logOf(d, A), [{ date: '2026-12-07', start: '13:00', end: '15:00', hours: 2, note: 'webhook' }]);
  ops.updateLog(d, A, 0, { note: 'only the note' });
  assert.deepEqual(logOf(d, A)[0], { date: '2026-12-07', start: '13:00', end: '15:00', hours: 2, note: 'only the note' });
});

test('giving an hours-only entry times turns it into a block', () => {
  const d = two(); ops.addLog(d, A, { date: '2026-11-20', hours: 0.75 });
  ops.updateLog(d, A, 0, { start: '10:00', end: '10:45' });
  assert.deepEqual(logOf(d, A)[0], { date: '2026-11-20', start: '10:00', end: '10:45', hours: 0.75, note: '' });
});

test('an invalid update is refused and changes nothing', () => {
  const d = two(); ops.addLog(d, A, { date: '2026-12-08', start: '09:00', end: '10:00' });
  const before = structuredClone(d);
  assert.throws(() => ops.updateLog(d, A, 0, { end: '08:45' }), /after/);
  assert.throws(() => ops.updateLog(d, A, 5, { note: 'x' }), /no longer exists/);
  assert.deepEqual(d, before);
});

test('moveLog moves an entry to another ticket, unchanged', () => {
  const d = two(); ops.addLog(d, A, { date: '2026-12-08', start: '09:00', end: '10:00', note: 'x' });
  ops.moveLog(d, A, 0, B);
  assert.equal(logOf(d, A), undefined, 'an empty log is removed');
  assert.deepEqual(logOf(d, B), [{ date: '2026-12-08', start: '09:00', end: '10:00', hours: 1, note: 'x' }]);
  assert.throws(() => ops.moveLog(d, B, 0, 'nope'), /no longer exists/);
  assert.deepEqual(logOf(d, B).length, 1);
});

test('validate refuses a block whose times are broken or whose hours do not match', () => {
  const d = withTickets({ id: A, type: 'ticket', log: [{ date: '2026-12-08', start: '09:00', end: '10:00', hours: 3, note: '' }] });
  assert.ok(validate(d).some((x) => /hours/.test(x)));
  d.tickets.items[0].log = [{ date: '2026-12-08', start: '09:07', end: '10:00', hours: 53 / 60, note: '' }];
  assert.ok(validate(d).length);
  d.tickets.items[0].log = [{ date: '2026-12-08', start: '09:00', hours: 1, note: '' }];
  assert.ok(validate(d).some((x) => /start and end/.test(x)), 'start without end');
});

test('blocks and hours-only entries survive the SQLite round trip', async () => {
  const d = two();
  ops.addLog(d, A, { date: '2026-12-08', start: '09:00', end: '10:15', note: 'a' });
  ops.addLog(d, A, { date: '2026-11-20', hours: 0.5, note: 'old' });
  const st = await openFolder(memoryFolder(), fakeClock());
  await st.create('m', d); await st.flush();
  const back = (await st.load('m')).data;
  assert.deepEqual(canonical(back), canonical(d));
  assert.deepEqual(logOf(back, A)[1], { date: '2026-11-20', hours: 0.5, note: 'old' }, 'no start or end appears on an hours-only entry');
});

test('a database from before blocks is backed up, upgraded, and its logs load as hours-only', async () => {
  const { MIGRATIONS } = await lib('store/migrations.js');
  const d = two(); ops.addLog(d, A, { date: '2026-11-20', hours: 2, note: 'old' });
  const folder = memoryFolder(), old = await openFolder(folder, fakeClock(), { migrations: MIGRATIONS.slice(0, 1) });
  await old.create('m', d); await old.flush(); await old.close();
  const st = await openFolder(folder, fakeClock());
  assert.equal(st.readOnly, false);
  assert.ok([...folder.files.keys()].some((k) => k.startsWith('backups/pre-migrate-v1-')));
  const back = (await st.load('m')).data;
  assert.deepEqual(logOf(back, A), [{ date: '2026-11-20', hours: 2, note: 'old' }]);
  ops.addLog(back, A, { date: '2026-12-08', start: '09:00', end: '09:30' });
  await st.save('m', back, (await st.load('m')).hash); await st.flush();
  assert.equal(logOf((await st.load('m')).data, A)[1].start, '09:00');
});
