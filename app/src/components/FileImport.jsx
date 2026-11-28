import { useState } from 'react';
import { openDataFile, previewImportFiles, createFromLegacy } from '../lib/records.js';
import { slugFromTitle } from '../lib/pick.js';
import { btn, quiet } from './modals/Modal.jsx';

const read = (f) => f.text();
const Shell = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 grid place-items-center overflow-auto bg-slate-900/40 p-4" role="presentation">
    <div role="dialog" aria-modal="true" aria-label={title} className="my-auto w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl" onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-semibold">{title}</h2><button type="button" aria-label="Close" className="text-xl text-slate-400 hover:text-slate-700" onClick={onClose}>×</button></div>
      {children}
    </div>
  </div>
);

/* Open a Data file from the device into this app's storage. A name that is taken asks before replacing (a Snapshot is taken first). */
export function OpenDataFile({ onDone, onClose }) {
  const [err, setErr] = useState(null), [pending, setPending] = useState(null);
  const finish = (name) => onDone(name);
  const pick = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    setErr(null);
    const name = slugFromTitle(f.name.replace(/\.json$/i, ''), []), text = await read(f);
    try { const r = await openDataFile(text, name); if (r.exists) setPending({ name, text }); else finish(name); } catch (x) { setErr(x.message); }
  };
  const replace = async () => { try { await openDataFile(pending.text, pending.name, { replace: true }); finish(pending.name); } catch (x) { setErr(x.message); } };
  return (
    <Shell title="Open a Data file" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">Choose a map Data file (.json) from this device. It is copied into this app; the file you choose is not changed.</p>
      {!pending && <input type="file" accept=".json,application/json" aria-label="Data file" onChange={pick} className="text-sm" />}
      {pending && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"><p className="mb-2">A map called “{pending.name}” already exists. Replace it? Its current version is kept as a Snapshot first.</p><div className="flex gap-2"><button type="button" className={`${btn} border-blue-600 bg-blue-600 text-white`} onClick={replace}>Replace it</button><button type="button" className={quiet} onClick={() => setPending(null)}>Cancel</button></div></div>}
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
    </Shell>
  );
}

/* Import an old map from its files: the map Markdown, and optionally its flows Markdown and tickets JSON. Checked for loss before anything is saved. */
export function ImportLegacyFiles({ taken = [], onDone, onClose }) {
  const [err, setErr] = useState(null), [p, setP] = useState(null), [busy, setBusy] = useState(false);
  const pick = async (e) => {
    setErr(null); setP(null);
    const files = [...e.target.files]; if (!files.length) return;
    const flows = files.find((f) => /\.flows\.md$/i.test(f.name)), tix = files.find((f) => /\.tickets\.json$/i.test(f.name)), maps = files.filter((f) => /\.md$/i.test(f.name) && f !== flows);
    if (maps.length !== 1) return setErr('Choose exactly one map file (.md), and optionally its .flows.md and .tickets.json files.');
    try {
      const base = maps[0].name.replace(/\.md$/i, ''), name = slugFromTitle(base, taken);
      const src = { mapMd: (await read(maps[0])).replace(/^\n+|\n+$/g, ''), flowsMd: flows ? (await read(flows)).replace(/^\n+|\n+$/g, '') : '', ticketsJson: tix ? JSON.parse(await read(tix)) : { nextId: 1, tickets: [] } };
      setP({ name, ...previewImportFiles(name, src) });
    } catch (x) { setErr('Could not read those files: ' + x.message); }
  };
  const create = async () => { setBusy(true); try { await createFromLegacy(p.name, p.data); onDone(p.name); } catch (x) { setErr(x.message); setBusy(false); } };
  const c = p?.report.counts, ok = p && !p.problems.length;
  return (
    <Shell title="Import legacy map" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">Choose the old files of one map: <code>name.md</code>, and optionally <code>name.flows.md</code> and <code>name.tickets.json</code>. They are only read. The import checks that nothing is lost before anything is saved.</p>
      <input type="file" multiple accept=".md,.json" aria-label="Legacy files" onChange={pick} className="text-sm" />
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}
      {p && (
        <div className="mt-3 rounded-xl border border-slate-200 p-3 text-sm">
          {c.departments} departments · {c.sheets} sheets and apps · {c.links} links · {c.flows} flows ({c.steps} steps) · {c.tickets} tickets
          <div className={`mt-2 font-medium ${ok ? 'text-emerald-700' : 'text-red-700'}`}>{ok ? '✓ Checked: nothing is lost' : '✗ ' + p.problems.join('; ')}</div>
          {p.report.unresolved.length > 0 && <div className="mt-2 text-slate-600">Kept by name, because they point at something not on the map:<ul className="ml-5 list-disc">{p.report.unresolved.map((u) => <li key={u}>{u}</li>)}</ul></div>}
          <button type="button" disabled={!ok || busy} className="mt-3 rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700 disabled:opacity-40" onClick={create}>{busy ? 'Creating…' : `Save as “${p.name}”`}</button>
        </div>
      )}
    </Shell>
  );
}
