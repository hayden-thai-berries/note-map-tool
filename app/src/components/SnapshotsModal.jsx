import { useEffect, useState } from 'react';
import { listSnapshots, restoreSnapshot, resolveClash, isDirty, getState } from '../lib/records.js';
import { btn, quiet } from './modals/Modal.jsx';
import ClashChoice from './ClashChoice.jsx';

/* The Snapshots of the open map, newest first. Restoring takes a Snapshot of the current state first, so a restore can be undone by restoring again. */
export default function SnapshotsModal({ onClose }) {
  const [list, setList] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false), [clash, setClash] = useState(false);
  useEffect(() => { listSnapshots().then(setList).catch((e) => setErr(e.message)); }, []);
  const restore = async (s) => {
    const when = s.time ? s.time.toLocaleString() : s.id;
    const lose = isDirty() ? ' Your unsaved changes will be lost.' : '';
    if (!window.confirm(`Restore the Snapshot from ${when}? The current saved version is kept as a new Snapshot first.${lose}`)) return;
    setBusy(true); setErr(null);
    try {
      const r = await restoreSnapshot(s.id);
      if (r.clash) { setClash(true); setBusy(false); return; }
      if (r.conflict) { setErr('The map changed since you opened it, so nothing was restored. Close this and choose Reload or Overwrite first.'); setBusy(false); } else onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  const settle = async (choice) => { try { await resolveClash(choice, getState().name); onClose(); } catch (e) { setClash(false); setErr(e.message); } };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-auto bg-slate-900/40 p-4" role="presentation">
      <div role="dialog" aria-modal="true" aria-label="Snapshots" className="my-auto w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
        <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">Snapshots</h2><button type="button" aria-label="Close" className="text-xl text-slate-400 hover:text-slate-700" onClick={onClose}>×</button></div>
        <p className="mb-3 text-sm text-slate-600">A Snapshot is taken before every save. The newest 20 are kept.</p>
        {!list && !err && <p className="text-sm text-slate-500">Loading…</p>}
        {list?.length === 0 && <p className="text-sm text-slate-500">No Snapshots yet. The first is taken the next time you save.</p>}
        {clash && <ClashChoice onChoose={settle} />}
        {err && <p role="alert" className="mb-2 text-sm text-red-700">{err}</p>}
        <ul className="max-h-80 overflow-auto">
          {list?.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 border-b border-slate-100 py-1.5 text-sm">
              <span>{s.time ? s.time.toLocaleString() : s.id}</span>
              <button type="button" className={quiet} disabled={busy} onClick={() => restore(s)}>Restore</button>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex justify-end"><button type="button" className={`${btn} border-slate-300 bg-white`} onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
