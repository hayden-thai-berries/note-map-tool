import { useEffect, useState } from 'react';
import { platform } from './lib/platform/index.js';
import { useNarrow } from './lib/viewport.js';
import { useRecords, openData, isDirty } from './lib/records.js';
import { model, flows, tickets, allNodes } from './data.js';
import Toolbar from './components/Toolbar.jsx';
import Overview from './views/Overview.jsx';
import Journey from './views/Journey.jsx';
import FlowMap from './views/FlowMap.jsx';
import Catalog from './views/Catalog.jsx';
import Detail from './views/Detail.jsx';
import Work from './views/Work.jsx';
import Flows from './views/Flows.jsx';
import Removed from './views/Removed.jsx';
import ImportPanel from './views/ImportPanel.jsx';
import { ModalProvider } from './components/modals/ModalHost.jsx';
import NewMap from './components/NewMap.jsx';
import MapMenu from './components/MapMenu.jsx';
import { OpenDataFile, ImportLegacyFiles, ImportExisting, useOpenCopy } from './components/FileImport.jsx';

const hashWs = () => location.hash.replace('#', '') || 'overview';

function Message({ title, children }) {
  return <div className="grid h-full place-items-center p-8"><div className="max-w-md text-center"><h1 className="mb-2 text-lg font-semibold">{title}</h1><p className="text-sm text-slate-600">{children}</p></div></div>;
}

export default function App() {
  const r = useRecords();
  const [names, setNames] = useState(null), [file, setFile] = useState(null), [state, setState] = useState({ status: 'loading' });
  const [ws, setWsState] = useState(hashWs), [sel, setSel] = useState(null), [fIdx, setFIdx] = useState(0), [creating, setCreating] = useState(false), [dialog, setDialog] = useState(null), [startupOpen, setStartupOpen] = useState(true), narrow = useNarrow(), [railOpen, setRailOpen] = useState(false), [noteOpen, setNoteOpen] = useState(() => { try { return localStorage.getItem('browser-note-dismissed') !== '1'; } catch { return true; } });
  const [editorTick, setEditorTick] = useState(0), copy = useOpenCopy();
  /* a read-only tab becomes the editor when the first tab closes: show what is on disk now */
  useEffect(() => platform().onEditor?.(() => setEditorTick((n) => n + 1)), []);
  /* the menu can be hidden on a wide screen, remembered between visits (on a narrow screen it is a drawer instead) */
  const [navShut, setNavShut] = useState(() => { try { return localStorage.getItem('navShut') === '1'; } catch { return false; } });
  const toggleNav = () => setNavShut((v) => { try { localStorage.setItem('navShut', v ? '0' : '1'); } catch { /* private window: just do not remember */ } return !v; });
  const created = (n) => { setCreating(false); setNames((l) => [...(l || []).filter((x) => x.name !== n), { name: n, hasData: true }].sort((a, b) => a.name.localeCompare(b.name))); setFile(n); setState({ status: 'ready' }); };
  const browser = platform().name === 'browser';
  const dismissNote = () => { setNoteOpen(false); try { localStorage.setItem('browser-note-dismissed', '1'); } catch { /* fine */ } };
  const imported = (n) => { setDialog(null); created(n); };
  const dialogs = <>
    {dialog === 'open' && <OpenDataFile onDone={imported} onClose={() => setDialog(null)} />}
    {dialog === 'import' && <ImportExisting onDone={() => { setDialog(null); loadList(); }} onClose={() => setDialog(null)} />}
    {dialog === 'legacy' && <ImportLegacyFiles taken={(names || []).map((x) => x.name)} onDone={imported} onClose={() => setDialog(null)} />}
  </>;
  const fileLinks = <div className="mb-3 flex flex-wrap gap-x-3 px-1 text-xs text-slate-500"><button type="button" className="hover:text-blue-600" onClick={() => setDialog('open')}>Open a Data file…</button><button type="button" className="hover:text-blue-600" onClick={() => setDialog('legacy')}>Import legacy map…</button></div>;
  const startup = platform().startupNotice;
  const note = startup && startupOpen ? <div role="note" className="flex items-start justify-between gap-3 bg-emerald-50 px-4 py-1.5 text-xs text-slate-700">{startup}<button type="button" aria-label="Dismiss" className="text-slate-500 hover:text-slate-800" onClick={() => setStartupOpen(false)}>×</button></div> : browser && noteOpen && <div role="note" className="flex items-start justify-between gap-3 bg-amber-50 px-4 py-1.5 text-xs text-slate-700">Maps in the web version are kept in this browser only. Clearing site data removes them, so Download a copy now and then.<button type="button" aria-label="Dismiss" className="text-slate-500 hover:text-slate-800" onClick={dismissNote}>×</button></div>;
  const setWs = (k) => { setRailOpen(false); setWsState(k); history.replaceState(null, '', '#' + k); };
  const pickMap = (n) => { if (!isDirty() || window.confirm('You have unsaved changes in this map. Discard them?')) setFile(n); };

  /* every map that has a data file or old files */
  const loadList = () => {
    platform().storage.listMaps().then((info) => {
      const list = info.map((x) => x.name);
      setNames(info);
      const last = (() => { try { return localStorage.getItem('last-map'); } catch { return null; } })();
      const want = new URLSearchParams(location.search).get('map')?.replace(/\.md$/, '');
      setFile(list.includes(want) ? want : list.includes(last) ? last : list.includes('work') ? 'work' : list[0] || null);
      if (!list.length) setState({ status: 'empty' });
    }).catch((e) => setState(e.message === 'NO_FOLDER' ? { status: 'no-folder' } : { status: 'error', message: e.message }));
  };
  useEffect(loadList, []);
  useEffect(() => {
    if (!file) return;
    setState({ status: 'loading' }); setSel(null); setFIdx(0);
    platform().storage.load(file).then((got) => {
      if (!got) return setState({ status: 'needs-import' });
      openData(file, got.data, got.hash); setState({ status: 'ready' });
    }).catch((e) => setState({ status: 'error', message: e.message }));
    try { localStorage.setItem('last-map', file); } catch { /* fine */ }
    const u = new URL(location.href); u.searchParams.set('map', file); history.replaceState(null, '', u);
  }, [file, editorTick]);
  /* the import panel finished: the data file now exists */
  useEffect(() => { if (state.status === 'needs-import' && r.name === file && r.data) { setState({ status: 'ready' }); setNames((l) => l.map((x) => (x.name === file ? { ...x, hasData: true } : x))); } }, [r.name, r.data, state.status, file]);

  if (platform().unsupported) return <Message title="Use Edge or Chrome">Sheets Map keeps your maps in a folder on your computer, and this browser cannot open one. Open this page in Microsoft Edge or Google Chrome. (Firefox and Safari do not support it yet.)</Message>;
  if (state.status === 'no-folder') {
    const renew = platform().folder.state() === 'prompt';
    return <div className="grid h-full place-items-center p-8"><div className="max-w-md text-center"><h1 className="mb-2 text-lg font-semibold">{renew ? 'Open your Data folder' : 'Choose your Data folder'}</h1><p className="mb-4 text-sm text-slate-600">{renew ? 'Your maps are in your Data folder. The browser asks you once per visit to allow access to it.' : <>Your maps are kept in one file, <code>sheets-map.db</code>, in a folder you choose. Pick an empty folder to start fresh, or the folder you used before.</>}</p><button type="button" className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700" onClick={() => platform().folder.choose().then((r) => { if (r) { setState({ status: 'loading' }); loadList(); } }).catch((e) => setState({ status: 'error', message: e.message }))}>{renew ? 'Open your Data folder' : 'Choose your Data folder…'}</button></div></div>;
  }
  if (state.status === 'error') return <Message title="Cannot load your records">{state.message}. Nothing has been changed.</Message>;
  if (state.status === 'empty') return <div className="grid h-full place-items-center p-8"><div className="w-80"><h1 className="mb-1 text-lg font-semibold">Start your first map</h1><p className="mb-3 text-sm text-slate-600">A map is the sheets your organisation uses, who owns them, and how data flows between them.</p><NewMap onCreated={created} /><p className="mt-3 text-center text-xs text-slate-500">or</p><div className="mt-1 flex justify-center gap-3 text-sm"><button type="button" className="text-blue-600 hover:underline" onClick={() => setDialog('open')}>Open a Data file</button><button type="button" className="text-blue-600 hover:underline" onClick={() => setDialog('legacy')}>Import legacy map</button></div>{platform().importMaps && <div className="mt-2 flex flex-col items-center gap-1 text-sm"><button type="button" className="text-blue-600 hover:underline" onClick={() => setDialog('import')}>Import existing maps</button><button type="button" className="text-blue-600 hover:underline" onClick={copy.pick}>Open a copied database…</button></div>}{copy.input}{browser && noteOpen && <div className="mt-4">{note}</div>}</div>{dialogs}</div>;
  if (!names || !file || state.status === 'loading') return <Message title="Loading…" />;

  const picker = names.length > 1 && <select aria-label="Map" value={file} onChange={(e) => pickMap(e.target.value)} className="mb-3 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm">{names.map((m) => <option key={m.name} value={m.name}>{m.name}{m.hasData ? '' : ' (not imported)'}</option>)}</select>;
  const newMap = creating ? <div className="mb-3"><NewMap taken={names.map((x) => x.name)} onCreated={created} onCancel={() => setCreating(false)} /></div> : <button type="button" className="mb-3 rounded-lg border border-dashed border-slate-300 px-2 py-1 text-left text-sm text-slate-600 hover:border-blue-500" onClick={() => setCreating(true)}>＋ New map</button>;
  if (state.status === 'needs-import') return <div className="flex h-full"><nav className="w-60 shrink-0 border-r border-slate-200 bg-white p-3"><div className="mb-2 px-2 font-semibold">Sheets map</div>{picker}{newMap}{fileLinks}</nav><main className="flex-1 overflow-auto"><ImportPanel name={file} /></main></div>;

  const open = tickets.filter((t) => t.status !== 'done'), blocked = open.filter((t) => t.status === 'blocked').length;
  const groups = [
    ['Map', [['overview', 'Overview', 'see and edit'], ['journey', 'Journey', 'how data travels']]],
    ['Docs', [['catalog', 'Catalog', allNodes().length], ['detail', 'Detail', '']]],
    ['Work', [['work', 'Tickets & projects', open.length + (blocked ? ' · ' + blocked + '!' : '')]]],
    ['Workflows', [['flows', 'Business flows', flows.length], ['flowmap', 'Flow map', (r.data.flowLinks || []).length || 'how flows connect']]],
    ['Safety', [['removed', 'Removed', r.data.removed.length || '']]],
  ];
  const toDetail = () => setWs('detail');
  return (
    <ModalProvider>
    <div className="relative flex h-full">
      {narrow && railOpen && <div className="fixed inset-0 z-30 bg-slate-900/30" role="presentation" onClick={() => setRailOpen(false)} />}
      {!narrow && navShut && <nav aria-label="Menu" className="flex w-10 shrink-0 flex-col items-center border-r border-slate-200 bg-white py-3">
        <button type="button" aria-label="Show menu" title="Show menu" aria-expanded="false" onClick={toggleNav} className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">»</button>
      </nav>}
      {(narrow ? railOpen : !navShut) && <nav aria-label="Menu" className={`flex w-60 shrink-0 flex-col overflow-auto border-r border-slate-200 bg-white p-3 ${narrow ? 'absolute inset-y-0 left-0 z-40 shadow-xl' : ''}`}>
        <div className="mb-1 flex items-center justify-between gap-2 px-2"><div className="min-w-0 truncate text-base font-semibold tracking-tight">{model.title}</div><div className="flex items-center gap-1"><MapMenu />{!narrow && <button type="button" aria-label="Hide menu" title="Hide menu" aria-expanded="true" onClick={toggleNav} className="rounded-lg px-2 py-0.5 text-slate-500 hover:bg-slate-100">«</button>}</div></div>
        {picker}
        {newMap}
        {fileLinks}
        {groups.map(([g, items]) => (
          <div key={g} className="mb-3"><div className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{g}</div>
            {items.map(([k, label, hint]) => (
              <button key={k} onClick={() => setWs(k)} className={`mb-0.5 flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${ws === k ? 'bg-slate-100 font-semibold shadow-[inset_3px_0_0_#0b6bcb]' : 'text-slate-600 hover:bg-slate-50'}`}>
                {label}<small className={`text-xs font-normal ${String(hint).includes('!') ? 'text-red-600' : 'text-slate-400'}`}>{hint}</small>
              </button>
            ))}
          </div>
        ))}
        {sel && <div className="mt-auto rounded-lg bg-slate-50 p-2 text-xs text-slate-500">Selected<div className="font-semibold text-slate-800">{allNodes().find((n) => n.key === sel)?.name}</div><button className="mt-1 text-blue-600" onClick={() => setSel(null)}>Clear</button></div>}
      </nav>}
      <div className="flex min-w-0 flex-1 flex-col">
        {platform().readOnlyNotice && <div role="note" className="border-b border-amber-300 bg-amber-50 px-4 py-1.5 text-xs text-slate-700"><b>Read-only.</b> {platform().readOnlyNotice}</div>}
        {note}
        {narrow && <button type="button" aria-label="Menu" aria-expanded={railOpen} className="flex items-center gap-2 border-b border-slate-200 bg-white px-4 py-1 text-left text-sm font-semibold" onClick={() => setRailOpen(!railOpen)}>☰ <span className="truncate">{model.title}</span></button>}
        <Toolbar />
        <main className="min-h-0 flex-1">
          {(ws === 'overview' || ws === 'structure') && <Overview key={file} setSel={setSel} />}
          {ws === 'journey' && <Journey key={file} sel={sel} setSel={setSel} onDetail={toDetail} />}
          {ws === 'catalog' && <Catalog key={file} sel={sel} setSel={setSel} onDetail={toDetail} />}
          {ws === 'detail' && <Detail key={file} sel={sel} setSel={setSel} />}
          {ws === 'work' && <div className="h-full overflow-auto"><Work key={file} /></div>}
          {ws === 'flows' && <Flows key={file} idx={fIdx} setIdx={setFIdx} />}
          {ws === 'flowmap' && <FlowMap key={file} onOpen={(i) => { setFIdx(i); setWs('flows'); }} />}
          {ws === 'removed' && <div className="h-full overflow-auto"><Removed /></div>}
        </main>
      </div>
    </div>
    {dialogs}
    </ModalProvider>
  );
}
