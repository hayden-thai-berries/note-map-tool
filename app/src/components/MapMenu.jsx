import { useEffect, useMemo, useRef, useState } from 'react';
import { useRecords } from '../lib/records.js';
import { validate } from '../lib/schema.js';
import { countIdMismatches } from '../lib/ops.js';
import { dataFileText, isDirty } from '../lib/records.js';
import { platform } from '../lib/platform/index.js';
import { useModals } from './modals/ModalHost.jsx';
import { useOpenCopy } from './FileImport.jsx';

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
  const native = platform().name === 'native', web = platform().name === 'web', [folder, setFolder] = useState(null), [backup, setBackup] = useState(null);
  useEffect(() => { if ((native || web) && shown) platform().folder.get().then(setFolder).catch(() => {}); }, [native, web, shown]);
  useEffect(() => { if (web && shown) platform().lastBackup().then(setBackup).catch(() => {}); }, [web, shown]);
  const changeFolder = async () => {
    setShown(false);
    if (isDirty() && !window.confirm('You have unsaved changes in this map. Change the folder and lose them?')) return;
    const r = await platform().folder.choose(web ? { change: true } : undefined).catch(() => null); if (r) location.reload();
  };
  const copy = useOpenCopy();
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
          {web && <button type="button" role="menuitem" className={item} onClick={changeFolder} title={folder || ''}>Change Data folder…<span className="max-w-16 truncate text-xs text-slate-400">{folder || ''}</span></button>}
          {web && <button type="button" role="menuitem" className={item} onClick={() => { setShown(false); copy.pick(); }}>Open a copied database…</button>}
          {web && <div className="px-2 py-1 text-xs text-slate-500" aria-label="Last backup">Last backup: {backup ? backup.toLocaleString() : 'none yet'}</div>}
          {native && <button type="button" role="menuitem" className={item} onClick={changeFolder} title={folder || ''}>Map folder…<span className="max-w-24 truncate text-xs text-slate-400">{folder ? folder.split('/').pop() : ''}</span></button>}
          <button type="button" role="menuitem" className={item} onClick={() => go('ai')}>AI settings…</button>
        </div>
      )}
    </div>
  );
}
