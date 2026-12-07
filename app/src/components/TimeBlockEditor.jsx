import { useState } from 'react';
import { commit, getState } from '../lib/records.js';
import * as o from '../lib/ops.js';
import { toMin, fromMin, snap15, timeProblem, findOverlap, defaultTimes } from '../lib/timesheet.js';
import { Btn } from './ui.jsx';

const f = 'rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm outline-none focus:border-blue-500';
const STARTS = Array.from({ length: 96 }, (_, i) => fromMin(i * 15)), ENDS = Array.from({ length: 96 }, (_, i) => fromMin((i + 1) * 15));
const todayStr = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const nowMin = () => { const x = new Date(); return x.getHours() * 60 + x.getMinutes(); };

/* One time block: date, start and end in 15-minute steps, a note. Used by the ticket form and the Timesheet.
 * Add mode (no `index`): a row that logs a block on `ticketId` ("Log", or `addLabel`); `extra` is put in front of the fields (the Timesheet's ticket chooser);
 * `preset` = { date, start, end } fills the fields (a new preset replaces them: give the component a new key).
 * Edit mode (`index` given): edits that entry, with Save block, Cancel and Move to. Saves go straight to the file (commit) and can be undone. onDone() after a save or cancel. */
export default function TimeBlockEditor({ data, ticketId, index = null, onDone, extra = null, addLabel = 'Log', preset }) {
  const edit = index !== null, ticket = data.tickets.items.find((t) => t.id === ticketId), entry = edit ? ticket?.log?.[index] : null;
  const [v, setV] = useState(() => {
    if (entry) {
      let { start, end } = entry;
      if (!start) { const s = defaultTimes(data, entry.date, 0).start; start = s === '24:00' ? '23:45' : s; end = fromMin(Math.min(1440, Math.max(toMin(start) + 15, snap15(toMin(start) + entry.hours * 60)))); }
      return { date: entry.date, start, end, note: entry.note || '', move: ticketId };
    }
    const date = preset?.date || todayStr();
    return { date, ...defaultTimes(data, date, nowMin()), note: '', move: ticketId, ...preset };
  });
  const [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const set = (k) => (e) => { setError(null); setV({ ...v, [k]: e.target.value }); };
  const setDate = (e) => setV({ ...v, date: e.target.value, ...(edit || !e.target.value ? {} : defaultTimes(data, e.target.value, nowMin())) });
  const bad = !v.date || timeProblem(v.start, v.end), hours = bad ? null : (toMin(v.end) - toMin(v.start)) / 60;
  const clash = bad ? null : findOverlap(data, v, edit ? { ticketId, index } : undefined);
  const submit = async () => {
    if (bad || busy || !ticketId) return;
    setBusy(true); setError(null);
    const r = await commit((d) => {
      if (!edit) return o.addLog(d, ticketId, { date: v.date, start: v.start, end: v.end, note: v.note });
      o.updateLog(d, ticketId, index, { date: v.date, start: v.start, end: v.end, note: v.note });
      if (v.move !== ticketId) o.moveLog(d, ticketId, index, v.move);
    });
    setBusy(false);
    if (r.ok) { if (edit) onDone?.(); else { const d = getState().data; setV((x) => ({ ...x, note: '', ...defaultTimes(d, x.date, nowMin()) })); onDone?.(); } }
    else setError(r.conflict ? 'This map changed on disk since you opened it. Reload it, then try again.' : r.error);
  };
  const enter = (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } };
  return (
    <div role="group" aria-label={edit ? 'Edit block' : 'Log time'} className={edit ? 'my-1 rounded-lg border border-blue-300 bg-white p-2' : 'mt-2'} onKeyDown={enter}>
      {extra}
      <div className="flex flex-wrap items-center gap-1.5">
        <input type="date" aria-label="Date" className={f} value={v.date} onChange={setDate} />
        <select aria-label="Start" className={`${f} font-mono`} value={v.start} onChange={set('start')}>{STARTS.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        <span className="text-slate-400">→</span>
        <select aria-label="End" className={`${f} font-mono`} value={v.end} onChange={set('end')}>{ENDS.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        <span className="ml-auto text-xs text-slate-500">{hours !== null && `= ${Math.round(hours * 100) / 100} h`}</span>
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        <input aria-label="Note" className={`${f} min-w-0 flex-1`} placeholder="What did you do? (optional)" value={v.note} onChange={set('note')} />
        {!edit && <Btn primary disabled={!!bad || busy || !ticketId} onClick={submit}>{addLabel}</Btn>}
      </div>
      {edit && (
        <div className="mt-1.5 flex items-center gap-1.5 text-sm">
          <Btn primary disabled={!!bad || busy} onClick={submit}>Save block</Btn><Btn onClick={() => onDone?.()}>Cancel</Btn>
          <span className="ml-1 text-xs text-slate-500">Move to</span>
          <select aria-label="Move to" className={`${f} min-w-0 flex-1`} value={v.move} onChange={set('move')}>
            <option value={ticketId}>this ticket</option>
            {data.tickets.items.filter((t) => t.id !== ticketId).map((t) => <option key={t.id} value={t.id}>{t.id} · {t.title}</option>)}
          </select>
        </div>
      )}
      {clash && <p aria-live="polite" className="mt-1.5 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">⚠ Overlaps {clash.start}–{clash.end} on {clash.ticketId} (allowed)</p>}
      {error && <p role="alert" className="mt-1.5 rounded-lg border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-800">{error}</p>}
      {!edit && <p className="mt-1 text-[11px] text-slate-400">Times move in 15-minute steps. Start defaults to where your last block that day ended.</p>}
    </div>
  );
}
