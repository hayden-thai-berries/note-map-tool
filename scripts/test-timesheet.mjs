// The Timesheet: a week of days, each with its blocks, unlogged gaps, overlaps and hours against the daily target.
// Pure functions in app/src/lib/timesheet.js. Written before the code. Run: node --test scripts/test-timesheet.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const lib = (f) => import(pathToFileURL(path.join(import.meta.dirname, '../app/src/lib', f)).href);
const ts = await lib('timesheet.js'), { emptyData } = await lib('schema.js'), { STEP } = await lib('ops.js');

const blk = (date, start, end, note = '') => ({ date, start, end, hours: (ts.toMin(end) - ts.toMin(start)) / 60, note });
function sample() {
  const d = emptyData('W'), add = (id, title, status, log) => d.tickets.items.push({ id, title, type: id[0] === 'P' ? 'project' : 'ticket', status, owner: '', sort: (d.tickets.items.length + 1) * STEP, log });
  add('T20261113.001', 'Automate headcount copy', 'doing', [blk('2026-12-08', '09:00', '10:15', 'columns'), blk('2026-12-07', '08:30', '10:00')]);
  add('P20261115.001', 'Rebuild Orders import', 'doing', [blk('2026-12-08', '10:15', '11:30')]);
  add('T20261112.001', 'Fix CRM sync failures', 'blocked', [blk('2026-12-08', '12:30', '14:00', 'vendor')]);
  add('T20261115.001', 'Slack reminders', 'todo', [blk('2026-12-08', '13:30', '14:00'), { date: '2026-12-08', hours: 0.5, note: 'no times' }]);
  add('T20261101.001', 'Lock Budget Tracker', 'done', [{ date: '2026-12-12', hours: 2, note: 'weekend' }]);
  add('T20261203.002', 'Fix orders date format', 'todo', undefined);
  return d;
}
const key = (e) => `${e.ticketId}#${e.index}`;

test('times convert to minutes and back, and snap to the nearest 15 minutes', () => {
  assert.equal(ts.toMin('09:15'), 555); assert.equal(ts.toMin('24:00'), 1440);
  assert.equal(ts.fromMin(555), '09:15'); assert.equal(ts.fromMin(1440), '24:00');
  assert.equal(ts.snap15(552), 555); assert.equal(ts.snap15(547), 540); assert.equal(ts.snap15(1439), 1440);
});

test('entryHours uses start and end when there are times, else the stored hours', () => {
  assert.equal(ts.entryHours({ start: '09:00', end: '10:15', hours: 99 }), 1.25);
  assert.equal(ts.entryHours({ hours: 0.75 }), 0.75);
});

test('a week runs Monday to Sunday around any day in it', () => {
  assert.equal(ts.mondayOf('2026-12-08'), '2026-12-07');
  assert.equal(ts.mondayOf('2026-12-13'), '2026-12-07', 'Sunday belongs to the week before it');
  assert.equal(ts.mondayOf('2026-12-07'), '2026-12-07');
  assert.deepEqual(ts.weekDates('2026-12-28'), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(ts.addDays('2026-03-28', 2), '2026-03-30', 'no daylight-saving slip');
});

test('the target applies only on the chosen days', () => {
  const t = { hours: 7, days: [1, 2, 3, 4, 5] };
  assert.equal(ts.targetFor('2026-12-08', t), 7);
  assert.equal(ts.targetFor('2026-12-12', t), null);
  assert.equal(ts.targetFor('2026-12-13', { hours: 6, days: [0] }), 6);
  assert.deepEqual(ts.DEFAULT_TARGET, { hours: 7, days: [1, 2, 3, 4, 5] });
});

test('a day lists its blocks by start time, hours-only entries last, with ticket details', () => {
  const e = ts.dayEntries(sample(), '2026-12-08');
  assert.deepEqual(e.map((x) => [x.ticketId, x.start ?? null]), [
    ['T20261113.001', '09:00'], ['P20261115.001', '10:15'], ['T20261112.001', '12:30'], ['T20261115.001', '13:30'], ['T20261115.001', null]]);
  assert.deepEqual(e[0], { ticketId: 'T20261113.001', index: 0, title: 'Automate headcount copy', type: 'ticket', status: 'doing', date: '2026-12-08', start: '09:00', end: '10:15', hours: 1.25, note: 'columns' });
  assert.equal(e[4].index, 1);
});

test('dayEntries can be limited to some tickets (the Work filters)', () => {
  const d = sample();
  assert.deepEqual(ts.dayEntries(d, '2026-12-08', d.tickets.items.filter((t) => t.type === 'project')).map((x) => x.ticketId), ['P20261115.001']);
});

test('gaps of 15 minutes or more between the first and last block are unlogged time', () => {
  assert.deepEqual(ts.gaps(ts.dayEntries(sample(), '2026-12-08')), [{ start: '11:30', end: '12:30', hours: 1 }]);
  const tiny = [blk('2026-12-08', '09:00', '10:00'), blk('2026-12-08', '10:00', '11:00')].map((x, i) => ({ ...x, ticketId: 'T', index: i }));
  assert.deepEqual(ts.gaps(tiny), []);
  assert.deepEqual(ts.gaps([]), []);
});

test('overlapping blocks are flagged, both of them; touching blocks are not', () => {
  const e = ts.dayEntries(sample(), '2026-12-08');
  assert.deepEqual([...ts.overlapKeys(e)].sort(), ['T20261112.001#0', 'T20261115.001#0']);
});

test('findOverlap finds a block on the same day that a new or edited block would overlap', () => {
  const d = sample();
  assert.equal(key(ts.findOverlap(d, { date: '2026-12-08', start: '10:00', end: '10:30' })), 'T20261113.001#0');
  assert.equal(ts.findOverlap(d, { date: '2026-12-08', start: '14:00', end: '15:00' }), null);
  assert.equal(ts.findOverlap(d, { date: '2026-12-08', start: '09:00', end: '10:15' }, { ticketId: 'T20261113.001', index: 0 }), null, 'a block never overlaps itself');
  assert.equal(ts.findOverlap(d, { date: '2026-12-09', start: '09:00', end: '10:00' }), null);
});

test('buildWeek totals each day and the week against the target', () => {
  const w = ts.buildWeek(sample(), '2026-12-10', { target: ts.DEFAULT_TARGET });
  assert.equal(w.monday, '2026-12-07'); assert.equal(w.days.length, 7);
  const [mon, tue, , , , sat, sun] = w.days;
  assert.deepEqual([mon.date, mon.hours, mon.target, mon.diff], ['2026-12-07', 1.5, 7, -5.5]);
  assert.deepEqual([tue.hours, tue.target, tue.diff], [5, 7, -2]);
  assert.equal(tue.entries.length, 5); assert.equal(tue.gaps.length, 1); assert.equal(tue.overlaps.size, 2);
  assert.deepEqual([sat.hours, sat.target, sat.diff], [2, null, null]);
  assert.deepEqual([sun.hours, sun.target], [0, null]);
  assert.equal(w.total, 8.5); assert.equal(w.targetTotal, 35);
});

test('defaultTimes starts where the last block of that day ended and ends now (rounded)', () => {
  const d = sample();
  assert.deepEqual(ts.defaultTimes(d, '2026-12-08', ts.toMin('15:07')), { start: '14:00', end: '15:00' });
  assert.deepEqual(ts.defaultTimes(d, '2026-12-08', ts.toMin('13:00')), { start: '14:00', end: '14:15' }, 'now is earlier than the start: 15 minutes');
  assert.deepEqual(ts.defaultTimes(d, '2026-12-09', ts.toMin('10:02')), { start: '09:00', end: '10:00' }, 'an empty day: the hour before now');
  assert.deepEqual(ts.defaultTimes(d, '2026-12-09', ts.toMin('00:05')), { start: '00:00', end: '00:15' });
});

test('searchTickets matches id or title, open tickets only unless done is asked for', () => {
  const d = sample();
  assert.deepEqual(ts.searchTickets(d, 'orders').map((t) => t.id), ['P20261115.001', 'T20261203.002']);
  assert.deepEqual(ts.searchTickets(d, '20261101').map((t) => t.id), []);
  assert.deepEqual(ts.searchTickets(d, '20261101', { showDone: true }).map((t) => t.id), ['T20261101.001']);
  assert.equal(ts.searchTickets(d, '').length, 5, 'an empty search lists every open ticket');
});
