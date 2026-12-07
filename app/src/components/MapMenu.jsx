import { useEffect, useMemo, useRef, useState } from 'react';
import { useRecords } from '../lib/records.js';
import { validate } from '../lib/schema.js';
import { countIdMismatches } from '../lib/ops.js';
import { dataFileText, isDirty } from '../lib/records.js';
import { platform } from '../lib/platform/index.js';
import { useModals } from './modals/ModalHost.jsx';
import { useOpenCopy } from './FileImport.jsx';
import { useDailyTarget } from '../lib/daily-target.js';

/* Mon first, as the target toggles show them; the value is a getDay() number */
const DAY_TOGGLES = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];

/* The gear beside the map title: Check map… and AI settings…. A count shows when the open map has problems to look at. */
export default function MapMenu() {
  const { data, name } = useRecords(), { open } = useModals(), [shown, setShown] = useState(false), box = useRef(null);
  const n = useMemo(() => (data ? countIdMismatches(data) + validate(data).length : 0), [data]);
  useEffect(() => {
    if (!shown) return;
    const away = (e) => { if (!box.current?.contains(e.target)) setShown(false); }, esc = (e) => { if (e.key === 'Escape') setShown(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [shown]);
  const go = (kind) => { setShown(false); open(kind); };
  const download = async () => {
    setShown(false);
    const text = await dataFileText(name); if (text == null) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = `${name}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const native = platform().name === 'native', web = platform().name === 'web', hasFolder = native || web, [folder, setFolder] = useState(null), [backup, setBackup] = useState(null);
  useEffect(() => { if (hasFolder && shown) platform().folder.get().then(setFolder).catch(() => {}); }, [hasFolder, shown]);
  useEffect(() => { if (hasFolder && shown) platform().lastBackup().then(setBackup).catch(() => {}); }, [hasFolder, shown]);
  const changeFolder = async () => {
    setShown(false);
    if (isDirty() && !window.confirm('You have unsaved changes in this map. Change the folder and lose them?')) return;
    const r = await platform().folder.choose({ change: true }).catch(() => null); if (r) location.reload();
  };
  const copy = useOpenCopy(), [target, setTarget] = useDailyTarget();
  const setHours = (e) => { const v = Number(e.target.value); if (e.target.value !== '' && v > 0 && v <= 24) setTarget({ ...target, hours: v }); };
  const toggleDay = (d, on) => setTarget({ ...target, days: (on ? [...target.days, d] : target.days.filter((x) => x !== d)).sort((a, b) => a - b) });
  const item = 'flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm hover:bg-slate-100';
  return (
    <div ref={box} className="relative">
      {copy.input}
      <button type="button" aria-label={n ? `Map settings (${n} to check)` : 'Map settings'} aria-haspopup="menu" aria-expanded={shown} title="Map settings" onClick={() => setShown(!shown)}
        className="relative grid h-7 w-7 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800">
        <svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="10" cy="10" r="2.6" /><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M4.7 15.3l1.4-1.4M13.9 6.1l1.4-1.4" />
        </svg>
        {n > 0 && <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">{n}</span>}
      </button>
      {shown && (
        <div role="menu" className="absolute right-0 top-8 z-30 w-56 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          <button type="button" role="menuitem" className={item} onClick={() => go('check')}>Check map…{n > 0 && <span className="rounded-full bg-red-100 px-1.5 text-xs font-semibold text-red-700">{n}</span>}</button>
          <button type="button" role="menuitem" className={item} onClick={() => go('snapshots')}>Snapshots…</button>
          {!native && <button type="button" role="menuitem" className={item} onClick={download}>Download data file</button>}
          {hasFolder && <button type="button" role="menuitem" className={item} onClick={changeFolder} title={folder || ''}>Change Data folder…<span className="max-w-16 truncate text-xs text-slate-400">{folder ? folder.split(/[\\/]/).pop() : ''}</span></button>}
          {hasFolder && <button type="button" role="menuitem" className={item} onClick={() => { setShown(false); copy.pick(); }}>Open a copied database…</button>}
          {hasFolder && <div className="px-2 py-1 text-xs text-slate-500" aria-label="Last backup">Last backup: {backup ? backup.toLocaleString() : 'none yet'}</div>}
          <button type="button" role="menuitem" className={item} onClick={() => go('ai')}>AI settings…</button>
          <div className="mt-1 border-t border-slate-200 px-2 pb-1 pt-2">
            <div className="text-sm font-semibold text-slate-800">Daily target</div>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-600">
              <input type="number" aria-label="Daily target hours" min="0.25" max="24" step="0.25" defaultValue={target.hours} onChange={setHours}
                className="w-16 rounded-md border border-slate-300 px-1.5 py-0.5 text-sm text-slate-800 focus:border-blue-500 focus:outline-none" />
              <span>h per day</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {DAY_TOGGLES.map(([d, label]) => (
                <label key={d} className="cursor-pointer rounded px-1.5 py-0.5 text-xs font-medium text-slate-400 ring-1 ring-slate-200 has-[:checked]:bg-blue-600 has-[:checked]:text-white has-[:checked]:ring-blue-600 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-blue-400">
                  <input type="checkbox" aria-label={`Target on ${label}`} className="sr-only" checked={target.days.includes(d)} onChange={(e) => toggleDay(d, e.target.checked)} />
                  {label}
                </label>
              ))}
            </div>
            <div className="mt-1.5 text-[11px] text-slate-400">Remembered in this browser / app</div>
          </div>
        </div>
      )}
    </div>
  );
}
