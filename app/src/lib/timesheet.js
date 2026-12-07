/* The Timesheet's arithmetic: times in 15-minute steps, weeks, a day's blocks with their gaps and overlaps, hours against a daily target.
 * Pure (no React, no DOM), so it runs in Node tests. Dates are 'YYYY-MM-DD' strings and are never turned into local Dates, so no daylight-saving slip. */
export const DEFAULT_TARGET = { hours: 7, days: [1, 2, 3, 4, 5] }; // days are JS getDay numbers: 0 Sunday .. 6 Saturday
const TIME_RE = /^(\d{2}):(\d{2})$/, DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n) => String(n).padStart(2, '0');

export const toMin = (t) => { const m = TIME_RE.exec(String(t)); return m ? +m[1] * 60 + +m[2] : NaN; };
export const fromMin = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
export const snap15 = (n) => Math.min(1440, Math.max(0, Math.round(n / 15) * 15));
/* hours of an entry: worked out from its times when it has them, else the stored hours */
export const entryHours = (e) => (e.start && e.end ? (toMin(e.end) - toMin(e.start)) / 60 : +e.hours || 0);

/* null if `t` is a time from 00:00 to 24:00 */
const timeOk = (t) => { const n = toMin(t); return n >= 0 && n <= 1440; };
export function validDate(s) { const m = DATE_RE.exec(String(s)); if (!m) return false; const x = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return x.getUTCFullYear() === +m[1] && x.getUTCMonth() === +m[2] - 1 && x.getUTCDate() === +m[3]; }
/* why a start and end cannot be a block (plain words), or null */
export function timeProblem(start, end) {
  if (!timeOk(start) || !timeOk(end)) return 'A time must look like 09:15, from 00:00 to 24:00.';
  if (toMin(start) % 15 || toMin(end) % 15) return 'Times move in 15-minute steps.';
  if (toMin(end) <= toMin(start)) return 'The end time must be after the start.';
  return null;
}

const utc = (s) => { const m = DATE_RE.exec(s); return Date.UTC(+m[1], +m[2] - 1, +m[3]); };
const dayOf = (s) => new Date(utc(s)).getUTCDay();
export const addDays = (s, n) => { const x = new Date(utc(s) + n * 86400000); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; };
export const mondayOf = (s) => addDays(s, -((dayOf(s) + 6) % 7));
export const weekDates = (s) => { const m = mondayOf(s); return [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(m, i)); };
/* hours expected on that day, or null on a day without a target */
export const targetFor = (date, target = DEFAULT_TARGET) => (target.days.includes(dayOf(date)) ? target.hours : null);

/* every log entry of that day (of `tickets`, default all live ones): blocks by start time, hours-only entries last */
export function dayEntries(d, date, tickets = d.tickets.items) {
  const out = [];
  for (const t of tickets) (t.log || []).forEach((e, index) => {
    if (e.date !== date) return;
    const x = { ticketId: t.id, index, title: t.title, type: t.type, status: t.status, date, hours: entryHours(e), note: e.note || '' };
    if (e.start && e.end) { x.start = e.start; x.end = e.end; }
    out.push(x);
  });
  return out.map((x, i) => [x, i]).sort(([a, i], [b, j]) => (a.start ? toMin(a.start) : Infinity) - (b.start ? toMin(b.start) : Infinity) || i - j).map(([x]) => x);
}
const blocks = (entries) => entries.filter((e) => e.start && e.end).sort((a, b) => toMin(a.start) - toMin(b.start));
/* stretches of 15 minutes or more between the first and the last block that no block covers */
export function gaps(entries) {
  const out = []; let reach = null;
  for (const e of blocks(entries)) {
    if (reach !== null && toMin(e.start) - reach >= 15) out.push({ start: fromMin(reach), end: e.start, hours: (toMin(e.start) - reach) / 60 });
    reach = Math.max(reach ?? 0, toMin(e.end));
  }
  return out;
}
const clash = (a, b) => toMin(a.start) < toMin(b.end) && toMin(b.start) < toMin(a.end);
const keyOf = (e) => `${e.ticketId}#${e.index}`;
/* keys ('ticketId#index') of every block that overlaps another */
export function overlapKeys(entries) {
  const bs = blocks(entries), out = new Set();
  bs.forEach((a, i) => bs.slice(i + 1).forEach((b) => { if (clash(a, b)) { out.add(keyOf(a)); out.add(keyOf(b)); } }));
  return out;
}
/* the first block on `block.date` that a new or edited block would overlap (`self` = the block being edited), or null */
export function findOverlap(d, block, self) {
  if (!block.start || !block.end || !(toMin(block.end) > toMin(block.start))) return null;
  return blocks(dayEntries(d, block.date)).find((e) => !(self && self.ticketId === e.ticketId && self.index === e.index) && clash(e, block)) || null;
}
/* a Monday-to-Sunday week around `date`, each day with its entries, hours, target, difference, gaps and overlaps */
export function buildWeek(d, date, { target = DEFAULT_TARGET, tickets } = {}) {
  const days = weekDates(date).map((day) => {
    const entries = dayEntries(d, day, tickets), hours = entries.reduce((a, e) => a + e.hours, 0), tg = targetFor(day, target);
    return { date: day, entries, hours, target: tg, diff: tg === null ? null : hours - tg, gaps: gaps(entries), overlaps: overlapKeys(entries) };
  });
  return { monday: days[0].date, days, total: days.reduce((a, x) => a + x.hours, 0), targetTotal: days.reduce((a, x) => a + (x.target || 0), 0) };
}
/* the times an add row starts with: from where that day's last block ended to now (rounded), at least 15 minutes */
export function defaultTimes(d, date, nowMinutes) {
  const last = blocks(dayEntries(d, date)).reduce((m, e) => Math.max(m, toMin(e.end)), -1), now = snap15(nowMinutes);
  let start = last >= 0 ? Math.min(last, 1425) : Math.max(0, now - 60), end = now;
  if (end <= start) end = start + 15;
  return { start: fromMin(start), end: fromMin(end) };
}
/* tickets whose id (or an old id) or title contains `q`; done ones only when asked for */
export function searchTickets(d, q, { showDone = false } = {}) {
  const w = String(q || '').trim().toLowerCase();
  return d.tickets.items.filter((t) => (showDone || t.status !== 'done') && (!w || [t.id, ...(t.formerIds || [])].some((i) => i.toLowerCase().includes(w)) || (t.title || '').toLowerCase().includes(w)));
}
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* "Tue 8 Dec" */
export const dayLabel = (s) => `${DAY[dayOf(s)]} ${+s.slice(8)} ${MON[+s.slice(5, 7) - 1]}`;
