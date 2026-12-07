import { useState } from 'react';
import { commit } from '../lib/records.js';
import * as o from '../lib/ops.js';
import { useDailyTarget } from '../lib/daily-target.js';
import { buildWeek, addDays, dayLabel, toMin, searchTickets } from '../lib/timesheet.js';
import TimeBlockEditor from './TimeBlockEditor.jsx';

const todayStr = () => new Date().toLocaleDateString('en-CA');
const PALETTE = ['#3b82f6', '#8b5cf6', '#ef4444', '#f59e0b', '#10b981', '#ec4899', '#06b6d4', '#84cc16'];
const colorOf = (id) => PALETTE[[...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const hh = (n) => Math.round(n * 100) / 100;
const GRID = 'grid grid-cols-[150px_minmax(0,1fr)_130px] items-center gap-3';

/* "Mon–Fri", "Mon–Sat", or a list when the days are not in one run (Monday first) */
function describeDays(days) {
  const order = [1, 2, 3, 4, 5, 6, 0].filter((x) => days.includes(x));
  if (!order.length) return 'no days';
  const run = order.every((x, i) => i === 0 || (order[i - 1] + 1) % 7 === x);
  return order.length > 2 && run ? `${WD[order[0]]}–${WD[order[order.length - 1]]}` : order.map((x) => WD[x]).join(', ');
}
function weekTitle(monday) {
  const a = monday, b = addDays(monday, 6), [ya, ma, da] = a.split('-').map(Number), [yb, mb, db] = b.split('-').map(Number);
  if (ya === yb && ma === mb) return `${da} – ${db} ${MON[mb - 1]} ${yb}`;
  return `${da} ${MON[ma - 1]}${ya === yb ? '' : ' ' + ya} – ${db} ${MON[mb - 1]} ${yb}`;
}

/* the bar of a day: its blocks coloured by ticket, unlogged gaps hatched, overlaps outlined */
function Strip({ day, lo, hi }) {
  const pos = (m) => `${((m - lo) / (hi - lo)) * 100}%`, w = (a, b) => `${((b - a) / (hi - lo)) * 100}%`;
  return (
    <div className="relative h-4 rounded bg-slate-100" aria-hidden="true">
      {day.gaps.map((g) => <div key={g.start} className="absolute inset-y-0 opacity-70" style={{ left: pos(toMin(g.start)), width: w(toMin(g.start), toMin(g.end)), background: 'repeating-linear-gradient(135deg,#cbd5e1 0 4px,transparent 4px 8px)' }} />)}
      {day.entries.filter((e) => e.start).map((e) => (
        <div key={`${e.ticketId}#${e.index}`} className={`absolute inset-y-0 ${day.overlaps.has(`${e.ticketId}#${e.index}`) ? 'ring-2 ring-inset ring-amber-400' : ''}`} style={{ left: pos(toMin(e.start)), width: w(toMin(e.start), toMin(e.end)), background: colorOf(e.ticketId) }} />
      ))}
    </div>
  );
}

/* pick a ticket by typing part of its id or title */
function TicketChooser({ data, value, onChange }) {
  const [q, setQ] = useState(''), [done, setDone] = useState(false), [shown, setShown] = useState(false), t = data.tickets.items.find((x) => x.id === value);
  if (t) return <div className="mb-1.5 flex items-center gap-1.5 text-sm"><span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2 py-0.5"><i className="h-2 w-2 rounded-full" style={{ background: colorOf(t.id) }} /><code className="text-xs">{t.id}</code> {t.title}<button type="button" aria-label="Choose another ticket" className="text-slate-400 hover:text-slate-700" onClick={() => onChange(null)}>×</button></span></div>;
  const found = searchTickets(data, q, { showDone: done }).slice(0, 8);
  return (
    <div className="relative mb-1.5" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setShown(false); }}>
      <input aria-label="Ticket" role="combobox" aria-expanded={shown} aria-autocomplete="list" autoComplete="off" className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm outline-none focus:border-blue-500" placeholder="Which ticket? Type an ID or part of the title" value={q} onFocus={() => setShown(true)} onChange={(e) => { setQ(e.target.value); setShown(true); }} onKeyDown={(e) => e.key === 'Escape' && setShown(false)} />
      {shown && (
        <div className="absolute left-0 right-0 z-20 mt-1 rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg">
          {found.map((x) => <div key={x.id} role="option" data-ticket-option={x.id} className="cursor-pointer px-2 py-1 hover:bg-blue-50" onMouseDown={(e) => { e.preventDefault(); onChange(x.id); }}><code className="mr-1.5 text-[11px] text-slate-500">{x.id}</code>{x.title} <span className="text-xs text-slate-400">{x.status}</span></div>)}
          {!found.length && <div className="px-2 py-1 text-slate-400">No open ticket matches.</div>}
          <label className="flex items-center gap-1 border-t border-slate-100 px-2 pt-1 text-xs text-slate-500"><input type="checkbox" aria-label="Show done" checked={done} onChange={(e) => setDone(e.target.checked)} />show done</label>
        </div>
      )}
    </div>
  );
}

function AddRow({ data, date, fill }) {
  const [ticketId, setTicketId] = useState(null);
  return (
    <div role="group" aria-label="Add block" className="border-t border-slate-100 px-3 py-2">
      <TimeBlockEditor key={`${date}|${fill?.start}|${fill?.end}`} data={data} ticketId={ticketId} addLabel="Add block" preset={{ date, ...fill }} extra={<TicketChooser data={data} value={ticketId} onChange={setTicketId} />} />
    </div>
  );
}

function Block({ e, other, data, onOpen, onEdit }) {
  const [sure, setSure] = useState(false), [err, setErr] = useState(null), k = `${e.ticketId}#${e.index}`;
  const del = async () => { const r = await commit((d) => o.removeLog(d, e.ticketId, e.index)); if (!r.ok) { setSure(false); setErr(r.conflict ? 'This map changed on disk. Reload it, then try again.' : r.error); } };
  return (
    <div data-block={k} {...(other ? { 'data-overlap': '' } : {})} className={`grid grid-cols-[110px_190px_minmax(0,1.2fr)_minmax(0,1fr)_60px_90px] items-center gap-3 border-t border-slate-100 px-3 py-1.5 text-sm first:border-t-0 ${other ? 'bg-amber-50' : ''}`}>
      {e.start ? <span className="font-mono">{e.start}–{e.end}</span> : <i className="text-slate-400">no times</i>}
      <span className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500"><i className="h-2 w-2 shrink-0 rounded-full" style={{ background: colorOf(e.ticketId) }} />{e.ticketId}</span>
      <button type="button" className="truncate text-left font-medium hover:text-blue-700 hover:underline" onClick={() => onOpen(e.ticketId)}>{e.title}</button>
      <span className="truncate text-slate-600">{other ? <span className="text-amber-800">⚠ overlaps {other.start}–{other.end} (allowed)</span> : e.note}</span>
      <span className="text-right">{hh(e.hours)} h</span>
      <span className="flex items-center justify-end gap-2">
        {sure ? <><button type="button" className="rounded-lg border border-red-300 bg-white px-1.5 text-xs text-red-700 hover:bg-red-50" onClick={del}>Yes, delete</button><button type="button" className="text-xs text-slate-500" onClick={() => setSure(false)}>Keep</button></>
          : <><button type="button" aria-label="Edit block" className="text-slate-400 hover:text-blue-700" onClick={() => onEdit(k)}>✎</button><button type="button" aria-label="Delete block" className="text-red-700" onClick={() => setSure(true)}>×</button></>}
      </span>
      {err && <p role="alert" className="col-span-full rounded-lg border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-800">{err}</p>}
    </div>
  );
}

/* A week of days: each opens to its blocks, unlogged gaps and an add row. Every change saves straight away. */
export default function Timesheet({ d, list, onOpen }) {
  const [target] = useDailyTarget(), today = todayStr();
  const [anchor, setAnchor] = useState(today), [opened, setOpened] = useState(() => new Set([today])), [editing, setEditing] = useState(null), [fill, setFill] = useState({});
  const w = buildWeek(d, anchor, { target, tickets: list });
  const blocks = w.days.flatMap((x) => x.entries.filter((e) => e.start));
  const lo = Math.min(480, ...blocks.map((e) => Math.floor(toMin(e.start) / 60) * 60)), hi = Math.max(1080, ...blocks.map((e) => Math.ceil(toMin(e.end) / 60) * 60));
  const labels = []; for (let m = Math.ceil(lo / 120) * 120; m <= hi; m += 120) labels.push(m);
  const toggle = (date) => setOpened((s) => { const n = new Set(s); n.has(date) ? n.delete(date) : n.add(date); return n; });
  const nav = 'rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm hover:border-blue-500';
  return (
    <div aria-label="Timesheet">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" aria-label="Previous week" className={nav} onClick={() => setAnchor(addDays(anchor, -7))}>◀</button>
        <button type="button" className={nav} onClick={() => setAnchor(today)}>Today</button>
        <button type="button" aria-label="Next week" className={nav} onClick={() => setAnchor(addDays(anchor, 7))}>▶</button>
        <h2 className="ml-2 text-base font-semibold">Week of {weekTitle(w.monday)}</h2>
        <span className="ml-auto text-sm text-slate-500"><b className="text-slate-900">{hh(w.total)} h</b> of {hh(w.targetTotal)} h this week <span className="ml-3 text-xs text-slate-400">Target {hh(target.hours)} h {describeDays(target.days)}</span></span>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className={`${GRID} border-b border-slate-100 px-3 py-1 text-[11px] text-slate-400`}>
          <span />
          <div className="relative h-4">{labels.map((m) => <span key={m} className="absolute -translate-x-1/2" style={{ left: `${((m - lo) / (hi - lo)) * 100}%` }}>{String(m / 60).padStart(2, '0')}:00</span>)}</div>
          <span className="text-right">hours / target</span>
        </div>
        {w.days.map((day) => {
          const open = opened.has(day.date), isToday = day.date === today, quiet = day.target === null || (day.date > today && !day.entries.length);
          return (
            <div key={day.date} data-day={day.date} data-open={open ? 'true' : 'false'} className={`border-b border-slate-100 last:border-b-0 ${quiet && !open ? 'text-slate-400' : ''}`}>
              <div className={`${GRID} cursor-pointer px-3 py-2 hover:bg-slate-50`} onClick={() => toggle(day.date)}>
                <span className="flex items-center gap-1.5 text-sm"><span className="w-3 text-[10px] text-slate-400">{open ? '▾' : '▸'}</span><b>{dayLabel(day.date).slice(0, 3)}</b> {dayLabel(day.date).slice(4)}{isToday && <span className="rounded bg-blue-600 px-1 text-[10px] font-semibold uppercase text-white">today</span>}</span>
                <Strip day={day} lo={lo} hi={hi} />
                <span className="text-right text-sm">
                  <b data-day-hours className={day.target !== null && day.hours >= day.target ? 'text-green-700' : ''}>{hh(day.hours)}</b>{day.target === null ? <span className="ml-1 text-xs text-slate-400">no target</span> : <> / {hh(day.target)} h {day.diff >= 0 ? <span className="text-green-700">✓</span> : day.date > today ? null : <span className="text-amber-700">−{hh(-day.diff)}</span>}</>}
                </span>
              </div>
              {open && (
                <div className="mx-3 mb-3 rounded-lg border border-slate-200">
                  {!day.entries.length && <p className="px-3 py-2 text-sm text-slate-400">Nothing logged on this day.</p>}
                  {(() => {
                    const rows = [], gapAt = (e) => day.gaps.filter((g) => g.end === e.start);
                    for (const e of day.entries) {
                      gapAt(e).forEach((g) => rows.push(
                        <div key={`gap${g.start}`} data-gap className="flex items-center gap-3 border-t border-slate-100 bg-slate-50 px-3 py-1 text-sm text-slate-400">
                          <span className="font-mono">{g.start}–{g.end}</span><i>{hh(g.hours)} h unlogged</i>
                          <button type="button" className="ml-auto rounded border border-dashed border-slate-300 px-2 text-xs hover:border-blue-500 hover:text-blue-700" onClick={() => setFill({ date: day.date, start: g.start, end: g.end })}>+ fill this gap</button>
                        </div>));
                      const k = `${e.ticketId}#${e.index}`;
                      rows.push(editing === k
                        ? <div key={k} className="border-t border-slate-100 px-3 py-1"><TimeBlockEditor data={d} ticketId={e.ticketId} index={e.index} onDone={() => setEditing(null)} /></div>
                        : <Block key={k} e={e} data={d} onOpen={onOpen} onEdit={setEditing} other={day.overlaps.has(k) ? day.entries.find((x) => x.start && `${x.ticketId}#${x.index}` !== k && toMin(x.start) < toMin(e.end) && toMin(e.start) < toMin(x.end)) : null} />);
                    }
                    return rows;
                  })()}
                  <AddRow data={d} date={day.date} fill={fill.date === day.date ? { start: fill.start, end: fill.end } : undefined} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-slate-500">Click a day to open it · Click a ticket title to open the ticket · Changes save straight away (Ctrl+Z undoes)</p>
    </div>
  );
}
