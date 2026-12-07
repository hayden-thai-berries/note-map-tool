// The web build on its Data folder (ADR 0006, ticket 05): sheets-map.db in a folder, written through the real File System Access
// code (fsa.js). Headless Chrome cannot drive showDirectoryPicker, so the page is started with window.__sheetsMapTestDirectory,
// which makes the Data folder the browser's private OPFS root (a real FileSystemDirectoryHandle).
// Cases: create + reload keeps the map; a second tab is read-only; the file replaced from outside gives Reload / Overwrite;
// no showDirectoryPicker (Firefox, Safari) gives the "use Edge or Chrome" page. Run: node scripts/e2e-data-folder.mjs
import { harness, reporter } from './lib/e2e-harness.mjs';
const r = reporter();
const dbHead = `(async () => { const d = await navigator.storage.getDirectory(); const f = await (await d.getFileHandle('sheets-map.db')).getFile(); return new TextDecoder('latin1').decode(new Uint8Array(await f.arrayBuffer()).slice(0, 15)); })()`;
const nodes = `[...document.querySelectorAll('.react-flow__node')].map((n) => n.textContent)`;

async function main() {
  const H = await harness({ web: true, testDirectory: true }), { js, until, click, typeLabel } = H;
  const saved = () => until(`document.querySelector('[role=status]').textContent.includes('Saved')`, 'saved');
  const rename = async (from, to) => {
    await until(`${nodes}.some((t) => t.startsWith(${JSON.stringify(from)}))`, 'node ' + from);
    await js(`[...document.querySelectorAll('.react-flow__node')].find((n) => n.textContent.startsWith(${JSON.stringify(from)})).click(), true`);
    await until(`!!document.querySelector('[role=dialog]')`, 'dialog'); await typeLabel('Name', to);
  };
  try {
    await H.goto(`${H.url}/#overview`);
    await until(`document.body.textContent.includes('Start your first map')`, 'first-map screen');
    await typeLabel('Title', 'Folder Test'); await click('Create map'); await until(`document.body.textContent.includes('This map is empty')`, 'map opened');
    await click('+ Add department'); await until(`!!document.querySelector('[role=dialog]')`, 'dialog'); await typeLabel('Name', 'Operations'); await H.dlg('Save'); await saved();
    r.check('the Data file is a SQLite database in the folder', (await js(dbHead)) === 'SQLite format 3');

    await H.goto(`${H.url}/#overview`);
    await until(`${nodes}.some((t) => t.startsWith('Operations'))`, 'map after reload');
    r.check('create a map, reload the page, and the map is still there', await js(`document.body.textContent.includes('Folder Test')`));
    r.check('the page has no "kept in this browser only" notice', await js(`!/this browser only/.test(document.body.textContent)`));

    // a second backup-making save, then the menu shows a last backup
    await rename('Operations', 'Finance'); await H.dlg('Save'); await saved();
    await js(`document.querySelector('[aria-label^="Map settings"]').click(), true`);
    await until(`/Last backup: \\d/.test(document.querySelector('[role=menu]').textContent)`, 'last backup', 3000).catch(() => {});
    const menu = await js(`document.querySelector('[role=menu]').textContent`);
    r.check('the map menu has Change Data folder and a last backup time', /Change Data folder/.test(menu) && /Last backup: \d/.test(menu), menu);
    await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })), true`);

    // a second tab is read-only
    const t2 = await H.openTab(`${H.url}/#overview`);
    await t2.until(`document.body.textContent.includes('Read-only')`, 'read-only banner');
    r.check('a second tab shows a read-only banner and the map', await t2.js(`document.body.textContent.includes('Finance') || [...document.querySelectorAll('.react-flow__node')].some((n) => n.textContent.startsWith('Finance'))`));
    await t2.until(`[...document.querySelectorAll('.react-flow__node')].some((n) => n.textContent.startsWith('Finance'))`, 'node');
    await t2.js(`[...document.querySelectorAll('.react-flow__node')].find((n) => n.textContent.startsWith('Finance')).click(), true`);
    await t2.until(`!!document.querySelector('[role=dialog]')`, 'tab 2 dialog');
    await t2.js(`(() => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith('Name')); const i = l.querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Intruder'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await t2.js(`[...document.querySelector('[role=dialog]').querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save').click(), true`);
    await t2.until(`/another tab/.test(document.querySelector('[role=dialog]')?.textContent || '')`, 'refusal message');
    r.check('a save in the second tab is refused with a clear message', true);
    await t2.close();
    await H.goto(`${H.url}/#overview`); await until(`${nodes}.some((t) => t.startsWith('Finance'))`, 'back');
    r.check('the refused edit never reached the file', await js(`!${nodes}.some((t) => t.startsWith('Intruder'))`));

    // the file replaced from outside (here: written to the folder from the page, as another program would)
    const swap = `(async (useSaved) => { const d = await navigator.storage.getDirectory(); const h = await d.getFileHandle('sheets-map.db'); const b = new Uint8Array(await (await h.getFile()).arrayBuffer()); if (useSaved === 'keep') { window.__A = b; return b.length; } const w = await h.createWritable(); await w.write(window.__A || b); await w.close(); return b.length; })`;
    await js(`${swap}('keep')`);                       // the file now: Finance
    await rename('Finance', 'Sales'); await H.dlg('Save'); await saved();   // the file: Sales (and Finance is what we kept)
    await js(`${swap}('write')`);                      // outside: the file goes back to Finance, newer modified time
    await rename('Sales', 'Marketing');
    await js(`[...document.querySelector('[role=dialog]').querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save').click(), true`);
    await until(`/Reload/.test(document.querySelector('[role=dialog]')?.textContent || '') && /Overwrite/.test(document.querySelector('[role=dialog]').textContent)`, 'Reload / Overwrite');
    r.check('a file replaced from outside offers Reload / Overwrite', true);
    await H.dlg('Reload (discard my edits)'); await until(`!document.querySelector('[role=dialog]')`, 'reloaded');
    await until(`${nodes}.some((t) => t.startsWith('Finance'))`, 'reloaded map');
    r.check('Reload shows the file as it is now', await js(`!${nodes}.some((t) => t.startsWith('Marketing') || t.startsWith('Sales'))`));

    await js(`${swap}('write')`);
    await rename('Finance', 'Marketing'); await js(`[...document.querySelector('[role=dialog]').querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save').click(), true`);
    await until(`/Overwrite/.test(document.querySelector('[role=dialog]')?.textContent || '')`, 'conflict 2');
    await H.dlg('Overwrite (keep my edits)'); await until(`!document.querySelector('[role=dialog]')`, 'overwritten');
    await H.goto(`${H.url}/#overview`); await until(`${nodes}.some((t) => t.startsWith('Marketing'))`, 'after overwrite');
    r.check('Overwrite writes my edit over the changed file', true);

    // a read-only tab waits for the lock: when the editing tab goes away, it reloads from disk and can save
    const t3 = await H.openTab(`${H.url}/#overview`);
    await t3.until(`document.body.textContent.includes('Read-only')`, 'tab 3 read-only');
    await H.send('Page.navigate', { url: 'about:blank' });
    await t3.until(`!document.body.textContent.includes('Read-only')`, 'banner gone', 8000);
    r.check('when the first tab closes, the waiting tab drops the read-only banner', true);
    await t3.until(`[...document.querySelectorAll('.react-flow__node')].some((n) => n.textContent.startsWith('Marketing'))`, 'tab 3 map');
    await t3.js(`[...document.querySelectorAll('.react-flow__node')].find((n) => n.textContent.startsWith('Marketing')).click(), true`);
    await t3.until(`!!document.querySelector('[role=dialog]')`, 'tab 3 dialog');
    await t3.js(`(() => { const l = [...document.querySelectorAll('label')].find((x) => x.textContent.trim().startsWith('Name')); const i = l.querySelector('input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, 'Promoted'); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await t3.js(`[...document.querySelector('[role=dialog]').querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save').click(), true`);
    await t3.until(`!document.querySelector('[role=dialog]') && document.querySelector('[role=status]').textContent.includes('Saved')`, 'tab 3 saved');
    r.check('the waiting tab becomes the editor and its save goes through', true);
    await t3.close();
    r.check('no JavaScript errors in the page', H.errors.length === 0, H.errors[0] || '');
  } catch (e) { console.log('FAIL', e.message); r.fail(); } finally { H.finish(); }
}
await main();

// Firefox / Safari: no showDirectoryPicker
{
  const H = await harness({ web: true, testDirectory: false, noPicker: true });
  try {
    await H.goto(`${H.url}/#overview`);
    await H.until(`document.body.textContent.includes('Use Edge or Chrome')`, 'browser message');
    r.check('without showDirectoryPicker the page says to use Edge or Chrome', await H.js(`!/Choose your Data folder/.test(document.body.textContent)`));
  } catch (e) { console.log('FAIL', e.message); r.fail(); } finally { H.finish(); }
}
process.exit(r.failed ? 1 : 0);
