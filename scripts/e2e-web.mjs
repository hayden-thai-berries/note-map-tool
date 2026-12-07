// The web build with NO server: maps live in sheets-map.db in the Data folder (the browser's private OPFS folder stands in for the picked one: window.__sheetsMapTestDirectory). Create, edit, save, Snapshots and restore, download and open a Data file,
// import legacy files, AI off until set up. Runs against the built app served as plain static files. Run: node scripts/e2e-web.mjs
import fs from 'node:fs'; import path from 'node:path';
import { harness, reporter } from './lib/e2e-harness.mjs';
import { openNode } from './lib/node-sqlite-driver.mjs';
import { openStore } from '../app/src/lib/store/store.js';
const root = path.resolve(import.meta.dirname, '..'), r = reporter();
const H = await harness({ web: true, testDirectory: true }), { js, until, click, typeLabel, type } = H;
const saved = () => until(`document.querySelector('[role=status]').textContent.includes('Saved')`, 'saved');
/* the Data file as it is on disk right now: read sheets-map.db out of the folder and open it with Node's SQLite */
/* every Snapshot in backups/ (not the pre-import ones), each opened with Node's SQLite and read as a map */
const snapshotsOf = async (name) => {
  const all = await js(`(async () => { const d = await navigator.storage.getDirectory(); const out = []; try { const b = await d.getDirectoryHandle('backups'); for await (const [n, h] of b.entries()) if (!n.startsWith('pre-')) out.push(Array.from(new Uint8Array(await (await h.getFile()).arrayBuffer()))); } catch {} return out; })()`);
  const found = [];
  for (const bytes of all) { const db = openNode(new Uint8Array(bytes)); try { const m = await openStore(db).load(name); if (m) found.push(m.data); } finally { db.close(); } }
  return found;
};
const stored = async (name) => {
  const bytes = await js(`(async () => { const d = await navigator.storage.getDirectory(); const f = await (await d.getFileHandle('sheets-map.db')).getFile(); return Array.from(new Uint8Array(await f.arrayBuffer())); })()`);
  const db = openNode(new Uint8Array(bytes)); try { return (await openStore(db).load(name))?.data ?? null; } finally { db.close(); }
};
try {
  await H.goto(`${H.url}/#overview`);
  await until(`document.body.textContent.includes('Start your first map')`, 'first-map screen');
  r.check('with no server, an empty app offers New map and Open a Data file', await js(`/Open a Data file/.test(document.body.textContent) && /Import legacy map/.test(document.body.textContent)`));
  await typeLabel('Title', 'Web Test'); await click('Create map'); await until(`document.body.textContent.includes('This map is empty')`, 'map opened');
  r.check('the map is stored in the Data file', (await stored('web-test'))?.schemaVersion === 1);

  // an edit and a save, twice, so there is a Snapshot to restore
  await click('+ Add department'); await until(`!!document.querySelector('[role=dialog]')`, 'dialog'); await typeLabel('Name', 'Operations'); await H.dlg('Save'); await saved();
  r.check('an edit is saved to the Data file', (await stored('web-test')).departments[0]?.name === 'Operations');
  await until(`[...document.querySelectorAll('.react-flow__node')].some((n) => n.textContent.startsWith('Operations'))`, 'node');
  await js(`[...document.querySelectorAll('.react-flow__node')].find((n) => n.textContent.startsWith('Operations')).click(), true`); await until(`!!document.querySelector('[role=dialog]')`, 'dialog 2'); await typeLabel('Name', 'Finance'); await H.dlg('Save'); await saved();
  r.check('a second save is stored', (await stored('web-test')).departments[0].name === 'Finance');

  // Snapshots
  await js(`document.querySelector('[aria-label^="Map settings"]').click(), true`); await click('Snapshots'); await until(`!!document.querySelector('[role=dialog][aria-label=Snapshots]')`, 'snapshots');
  await until(`document.querySelectorAll('[role=dialog] li').length > 0`, 'snapshot list');
  const n = await js(`document.querySelectorAll('[role=dialog] li').length`);
  r.check('Snapshots lists the backup made before the first change (backups are time-based, one per 10 minutes)', n === 1, String(n));
  await js(`window.confirm = () => true; [...document.querySelectorAll('[role=dialog] li')].at(-1).querySelector('button').click(), true`);
  await until(`!document.querySelector('[role=dialog]')`, 'restored');
  const after = await stored('web-test');
  r.check('Restore writes the chosen version (the oldest: an empty map)', after.departments.length === 0);

  // Download = what is stored
  await js(`window.__dl = null; URL.createObjectURL = (b) => { b.text().then((t) => { window.__dl = t; }); return 'blob:x'; }; HTMLAnchorElement.prototype.click = function () {}; true`);
  await js(`document.querySelector('[aria-label^="Map settings"]').click(), true`); await click('Download data file'); await until(`window.__dl`, 'download');
  const dl = await js('window.__dl'), now = await stored('web-test');
  r.check('Download gives exactly the stored Data file', JSON.stringify(JSON.parse(dl)) === JSON.stringify(now) && dl.endsWith('\n'));
  const dlPath = path.join(H.sandbox, 'dl.json'); fs.writeFileSync(dlPath, dl);

  // Open a Data file: new name
  const other = JSON.parse(dl); other.title = 'Brought in'; fs.writeFileSync(path.join(H.sandbox, 'brought.json'), JSON.stringify(other));
  await click('Open a Data file'); await until(`!!document.querySelector('[role=dialog]')`, 'open dialog');
  await H.setFiles('Data file', [path.join(H.sandbox, 'brought.json')]); await until(`document.body.textContent.includes('Brought in')`, 'opened map');
  r.check('Open a Data file saves it into the Data file', (await stored('brought'))?.title === 'Brought in');
  // clash asks first
  other.title = 'Brought in again'; fs.writeFileSync(path.join(H.sandbox, 'brought.json'), JSON.stringify(other));
  await click('Open a Data file'); await until(`!!document.querySelector('[role=dialog]')`, 'open dialog 2'); await H.setFiles('Data file', [path.join(H.sandbox, 'brought.json')]);
  await until(`document.body.textContent.includes('Replace it?')`, 'clash question');
  r.check('a name that is taken asks before replacing', true);
  await H.dlg('Replace it'); await until(`!document.querySelector('[role=dialog]')`, 'replaced');
  for (let i = 0; i < 40 && (await stored('brought'))?.title !== 'Brought in again'; i++) await H.sleep(250);   // the file is written about a second after the save
  r.check('replacing a map writes the new version', (await stored('brought'))?.title === 'Brought in again');
  r.check('replacing keeps the old version as a Snapshot', (await snapshotsOf('brought')).some((m) => m.title === 'Brought in'));

  // Import legacy files
  fs.copyFileSync(path.join(root, 'maps/demo.md'), path.join(H.sandbox, 'demo.md')); fs.copyFileSync(path.join(root, 'maps/demo.flows.md'), path.join(H.sandbox, 'demo.flows.md')); fs.copyFileSync(path.join(root, 'maps/demo.tickets.json'), path.join(H.sandbox, 'demo.tickets.json'));
  await click('Import legacy map'); await until(`!!document.querySelector('[role=dialog]')`, 'legacy dialog');
  await H.setFiles('Legacy files', ['demo.md', 'demo.flows.md', 'demo.tickets.json'].map((f) => path.join(H.sandbox, f)));
  await until(`document.body.textContent.includes('Checked: nothing is lost')`, 'lossless check');
  r.check('legacy import shows the lossless check before saving', !(await stored('demo')));
  await js(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.textContent.startsWith('Save as')).click(), true`); await until(`!document.querySelector('[role=dialog]')`, 'imported');
  const demo = await stored('demo');
  r.check('the imported map is saved as a new Data file', demo?.sheets.length === 16, String(demo?.sheets.length));
  r.check('the legacy files were not changed', fs.readFileSync(path.join(H.sandbox, 'demo.md'), 'utf8') === fs.readFileSync(path.join(root, 'maps/demo.md'), 'utf8'));

  // AI is off until a key is set (full AI cases: e2e-web-ai.mjs)
  await js(`document.querySelector('[aria-label^="Map settings"]').click(), true`); await click('AI settings'); await until(`!!document.querySelector('[role=dialog][aria-label=AI]')`, 'ai panel');
  r.check('AI is off until a key is set, with the how-to and the settings form', await js(`/AI settings/.test(document.querySelector('[aria-label="AI status"]').textContent) && !!document.querySelector('[aria-label="AI settings"]')`));
  r.check('no JavaScript errors in the page', H.errors.length === 0, H.errors[0] || '');
} catch (e) { console.log('FAIL', e.message); r.fail(); } finally { H.finish(); }

// Import existing maps (ticket 06), on an empty Data folder: Data files, then the old browser storage
const demo0 = JSON.parse(fs.readFileSync(path.join(root, 'data/demo.json'), 'utf8'));
{
  const H2 = await harness({ web: true, testDirectory: true });
  try {
    await H2.goto(`${H2.url}/#overview`);
    await H2.until(`document.body.textContent.includes('Start your first map')`, 'empty screen');
    await H2.click('Import existing maps'); await H2.until(`!!document.querySelector('[role=dialog]')`, 'import dialog'); await H2.sleep(400);
    r.check('with no old storage, only "From Data files" is offered', await H2.js(`!/old storage/.test(document.querySelector('[role=dialog]').textContent) && /From Data files/.test(document.querySelector('[role=dialog]').textContent)`));
    fs.writeFileSync(path.join(H2.sandbox, 'good.json'), JSON.stringify({ ...demo0, title: 'Good One' })); fs.writeFileSync(path.join(H2.sandbox, 'junk.json'), '{"hello":1}');
    await H2.setFiles('Data files', ['good.json', 'junk.json'].map((f) => path.join(H2.sandbox, f)));
    await H2.until(`/Imported: 1/.test(document.body.textContent)`, 'result');
    r.check('the result shows what was imported and what failed, with the reason', await H2.js(`/Imported: 1 \\(good\\)/.test(document.body.textContent) && /Could not import 1/.test(document.body.textContent) && /junk: Not a map data file/.test(document.body.textContent)`));
    await H2.click('Done'); await H2.until(`document.body.textContent.includes('Good One')`, 'map open');
    await H2.js(`document.querySelector('[aria-label^="Map settings"]').click(), true`);
    r.check('the map menu has "Open a copied database…"', await H2.js(`/Open a copied database/.test(document.querySelector('[role=menu]').textContent)`));
  } catch (e) { console.log('FAIL', e.message); r.fail(); } finally { H2.finish(); }
}
{
  const H3 = await harness({ web: true, testDirectory: true });
  try {
    await H3.goto(`${H3.url}/#overview`);
    await H3.js(`(async () => { const db = await new Promise((res, rej) => { const q = indexedDB.open('sheets-map', 1); q.onupgradeneeded = () => { q.result.createObjectStore('data'); q.result.createObjectStore('history'); }; q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); await new Promise((res) => { const t = db.transaction('data', 'readwrite'); t.objectStore('data').put({ text: ${JSON.stringify(JSON.stringify({ ...demo0, title: 'Old Browser Map' }))}, hash: 'x' }, 'oldmap'); t.oncomplete = res; }); db.close(); return true; })()`);
    await H3.goto(`${H3.url}/#overview`);
    await H3.until(`document.body.textContent.includes('Start your first map')`, 'empty screen');
    await H3.click('Import existing maps'); await H3.until(`/1 map found/.test(document.body.textContent)`, 'old storage count');
    r.check('the old browser storage is offered with the number of maps found', true);
    await H3.click("From this browser's old storage"); await H3.until(`/Imported: 1/.test(document.body.textContent)`, 'result');
    await H3.click('Done'); await H3.until(`document.body.textContent.includes('Old Browser Map')`, 'map open');
    r.check('the old browser storage map comes in and opens', true);
    r.check('the old storage was only read', await H3.js(`(async () => { const db = await new Promise((res) => { const q = indexedDB.open('sheets-map'); q.onsuccess = () => res(q.result); }); const n = await new Promise((res) => { const q = db.transaction('data').objectStore('data').count(); q.onsuccess = () => res(q.result); }); db.close(); return n === 1; })()`));
  } catch (e) { console.log('FAIL', e.message); r.fail(); } finally { H3.finish(); }
}
process.exit(r.failed ? 1 : 0);
