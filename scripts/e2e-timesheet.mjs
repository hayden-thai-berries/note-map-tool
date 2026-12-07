// The Timesheet tab, time blocks and the creation-date fix in a real browser, on a throwaway sandbox. Written before the code.
// Run: node scripts/e2e-timesheet.mjs  (needs Chrome and node; builds nothing: `npm run e2e` builds app/dist first)
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { harness, reporter } from './lib/e2e-harness.mjs';
const root = path.resolve(import.meta.dirname, '..'), lib = (f) => import(pathToFileURL(path.join(root, 'app/src/lib', f)).href);
const { importLegacy } = await lib('import-legacy.js'), { validate } = await lib('schema.js'), ts = await lib('timesheet.js');
const rd = (f) => fs.readFileSync(path.join(root, 'maps', f), 'utf8');
const demo = importLegacy({ mapMd: rd('demo.md'), flowsMd: rd('demo.flows.md'), ticketsJson: JSON.parse(rd('demo.tickets.json')) }).data;

/* a busy day today: a gap 11:30-12:30, and B's second block overlaps C's */
const today = new Date().toLocaleDateString('en-CA'), lastWeek = ts.addDays(today, -7);
const blk = (date, start, end, note = '') => ({ date, start, end, hours: (ts.toMin(end) - ts.toMin(start)) / 60, note });
const open = demo.tickets.items.filter((t) => t.status !== 'done'), [A, B, C, D] = open.map((t) => t.id);
const T = (id) => demo.tickets.items.find((t) => t.id === id);
T(A).log = [blk(today, '09:00', '10:15', 'first')];
T(B).log = [blk(today, '10:15', '11:30'), blk(today, '13:30', '14:00')];
T(C).log = [blk(today, '12:30', '14:00', 'vendor')];
T(D).log = [{ date: today, hours: 0.5, note: 'no times' }, blk(lastWeek, '09:00', '11:00', 'last week')];

const r = reporter(), H = await harness({ data: { 'demo.json': demo } }), { js, until, click } = H;
const q = JSON.stringify;
const saved = () => until(`document.querySelector('[role=status]').textContent.includes('Saved')`, 'saved');
const file = () => H.readJson('data/demo.json').tickets.items;
const logOf = (id) => file().find((t) => t.id === id || (t.formerIds || []).includes(id))?.log;
const fileHas = async (fn, what) => { for (let i = 0; i < 40; i++) { try { if (fn()) return true; } catch {} await H.sleep(150); } throw new Error('the file never showed: ' + what); };
/* set an input or select found by a CSS selector the way React sees it */
const setVal = (sel, value) => js(`(() => { const e = document.querySelector(${q(sel)}); if (!e) throw new Error('no field ' + ${q(sel)}); const p = e.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype; if (e.type === 'checkbox') { if (e.checked !== ${q(value)}) e.click(); return true; } Object.getOwnPropertyDescriptor(p, 'value').set.call(e, ${q(value)}); e.dispatchEvent(new Event(e.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
const press = (sel) => js(`(() => { const e = document.querySelector(${q(sel)}); if (!e) throw new Error('no element ' + ${q(sel)}); e.click(); return true; })()`);
const pressText = (scope, text) => js(`(() => { const s = document.querySelector(${q(scope)}); if (!s) throw new Error('no scope ' + ${q(scope)}); const b = [...s.querySelectorAll('button')].find((x) => x.textContent.trim().startsWith(${q(text)})); if (!b) throw new Error('no button ' + ${q(text)}); b.click(); return true; })()`);
const day = `[data-day="${today}"]`, hoursOf = (d) => js(`document.querySelector('[data-day="${d}"] [data-day-hours]')?.textContent.trim()`);
const add = `${day} [role=group][aria-label="Add block"]`;
const pickTicket = async (scope, query, id) => {
  await setVal(`${scope} [aria-label=Ticket]`, query);
  await until(`!!document.querySelector('${scope} [data-ticket-option="${id}"]')`, 'ticket choice ' + id);
  await js(`(() => { const o = document.querySelector('${scope} [data-ticket-option="${id}"]'); o.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); o.click(); return true; })()`);
};
try {
  r.check('the sandbox has four open tickets and is valid', open.length >= 4 && validate(demo).length === 0);
  await H.goto(`${H.url}/?map=demo#overview`); await until(`document.body.textContent.includes('Tickets & projects')`, 'app'); await click('Tickets & projects');
  await until(`!!document.querySelector('[role=group][aria-label=View]')`, 'work'); await click('Timesheet');
  await until(`!!document.querySelector('[aria-label=Timesheet] ${day}')`, 'timesheet');
  r.check('the week runs Monday to Sunday and today is open', await js(`document.querySelectorAll('[aria-label=Timesheet] [data-day]').length === 7 && document.querySelector('${day}').getAttribute('data-open') === 'true'`));
  r.check('today adds up blocks and hours-only entries', (await hoursOf(today)) === '5', await hoursOf(today));
  r.check('the 11:30–12:30 gap shows as unlogged', await js(`[...document.querySelectorAll('${day} [data-gap]')].some((g) => g.textContent.includes('11:30') && g.textContent.includes('12:30'))`));
  r.check('the two overlapping blocks are flagged', await js(`document.querySelectorAll('${day} [data-block][data-overlap]').length === 2 && document.querySelector('${day} [data-block="${B}#1"]').textContent.includes('overlaps')`));
  r.check('blocks are in time order, hours-only last', await js(`JSON.stringify([...document.querySelectorAll('${day} [data-block]')].map((b) => b.getAttribute('data-block')))`) === q([`${A}#0`, `${B}#0`, `${C}#0`, `${B}#1`, `${D}#0`]));
  r.check('the Timesheet tab is remembered', await js(`localStorage.getItem('tview') === 'timesheet'`));

  /* fill the gap: start and end come from it; pick a ticket by searching */
  await pressText(`${day} [data-gap]`, '+ fill this gap');
  r.check('+ fill this gap puts its times in the add row', await js(`document.querySelector('${add} [aria-label=Start]').value === '11:30' && document.querySelector('${add} [aria-label=End]').value === '12:30'`));
  await pickTicket(add, T(A).title.slice(0, 6), A); await setVal(`${add} [aria-label=Note]`, 'filled gap');
  await pressText(add, 'Add block');
  await fileHas(() => logOf(A).some((e) => e.start === '11:30' && e.end === '12:30' && e.hours === 1 && e.note === 'filled gap'), 'the new block');
  r.check('Add block saves straight away', true);
  await until(`document.querySelector('${day} [data-day-hours]').textContent.trim() === '6'`, 'six hours');
  r.check('the gap is gone and the day total follows', await js(`!document.querySelector('${day} [data-gap]')`));

  /* edit a block's end time */
  await press(`${day} [data-block="${B}#0"] [aria-label="Edit block"]`);
  const ed = `${day} [role=group][aria-label="Edit block"]`;
  await until(`!!document.querySelector('${ed}')`, 'editor');
  await setVal(`${ed} [aria-label=End]`, '11:00'); await pressText(ed, 'Save block');
  await fileHas(() => logOf(B)[0].end === '11:00' && logOf(B)[0].hours === 0.75, 'the edited end');
  r.check('editing a block changes its end and hours', true);
  r.check('an end time off the 15-minute grid cannot be chosen', await (async () => { await press(`${day} [data-block="${B}#0"] [aria-label="Edit block"]`); await until(`!!document.querySelector('${ed}')`, 'editor again'); const ok = await js(`![...document.querySelectorAll('${ed} [aria-label=End] option')].some((o) => !/^\\d\\d:(00|15|30|45)$/.test(o.value))`); await pressText(ed, 'Cancel'); return ok; })());

  /* move C's block to A */
  await press(`${day} [data-block="${C}#0"] [aria-label="Edit block"]`); await until(`!!document.querySelector('${ed}')`, 'editor for C');
  await setVal(`${ed} [aria-label="Move to"]`, A); await pressText(ed, 'Save block');
  await fileHas(() => !logOf(C) && logOf(A).some((e) => e.start === '12:30' && e.note === 'vendor'), 'the moved block');
  r.check('Move to puts the block on the other ticket', true);

  /* delete asks first; undo brings it back */
  await press(`${day} [data-block="${D}#0"] [aria-label="Delete block"]`);
  r.check('Delete asks before deleting', await js(`!!document.querySelector('${day} [data-block="${D}#0"]')`));
  await pressText(`${day} [data-block="${D}#0"]`, 'Yes, delete');
  await fileHas(() => !logOf(D).some((e) => e.note === 'no times'), 'the deleted entry');
  r.check('confirmed delete removes the entry from the file', true);
  await click('Undo'); await until(`!!document.querySelector('${day} [data-block="${D}#0"]')`, 'undo');
  r.check('Undo brings a deleted block back', true);
  await click('Save'); await saved();

  /* weeks */
  await press('[aria-label="Previous week"]'); await until(`!!document.querySelector('[data-day="${lastWeek}"]')`, 'last week');
  r.check('Previous week shows last week’s blocks', (await hoursOf(lastWeek)) === '2');
  await pressText('[aria-label=Timesheet]', 'Today'); await until(`!!document.querySelector('${day}')`, 'back to this week');
  r.check('Today comes back to this week', true);

  /* the daily target lives in the gear menu and is remembered */
  await press('[aria-label^="Map settings"]'); await until(`!!document.querySelector('[aria-label="Daily target hours"]')`, 'gear menu');
  await setVal('[aria-label="Daily target hours"]', '6'); await setVal('[aria-label="Target on Sat"]', true);
  await H.sleep(200); await press('[aria-label^="Map settings"]');
  const sat = ts.weekDates(ts.mondayOf(today))[5];
  r.check('the target changes the day rows and is remembered', await js(`JSON.parse(localStorage.getItem('dailyTarget')).hours === 6 && document.querySelector('[data-day="${sat}"]').textContent.includes('/ 6')`));

  /* the ticket form uses the same block editor */
  await js(`(() => { const b = [...document.querySelectorAll('${day} [data-block="${A}#0"] button')].find((x) => x.textContent.includes(${q(T(A).title)})); b.click(); return true; })()`);
  await until(`!!document.querySelector('form[aria-label=Ticket] [role=group][aria-label="Log time"]')`, 'ticket form');
  const lg = `form[aria-label=Ticket] [role=group][aria-label="Log time"]`;
  r.check('the ticket form lists blocks with their times', await js(`document.querySelector('form[aria-label=Ticket]').textContent.includes('09:00–10:15')`));
  await setVal(`${lg} [aria-label=Date]`, today); await setVal(`${lg} [aria-label=Start]`, '15:00'); await setVal(`${lg} [aria-label=End]`, '15:45'); await setVal(`${lg} [aria-label=Note]`, 'from the form');
  await pressText(lg, 'Log');
  await fileHas(() => logOf(A).some((e) => e.start === '15:00' && e.end === '15:45' && e.hours === 0.75), 'logged from the form');
  r.check('Log in the ticket form saves a block', true);

  /* change the creation date */
  const back = ts.addDays(today, -3), letter = A[0], want = letter + back.replace(/-/g, '') + '.';
  await pressText('form[aria-label=Ticket]', 'Change creation date…');
  await until(`!!document.querySelector('[role=dialog][aria-label="Change creation date"]')`, 'date dialog');
  await setVal('[role=dialog][aria-label="Change creation date"] [aria-label="Created on"]', back);
  await until(`document.querySelector('[role=dialog][aria-label="Change creation date"]').textContent.includes(${q(want)})`, 'preview of the new id');
  r.check('the dialog shows the new ID before changing it', true);
  await pressText('[role=dialog][aria-label="Change creation date"]', 'Change date');
  await fileHas(() => file().some((t) => t.id.startsWith(want) && (t.formerIds || []).includes(A)), 'the new id');
  const newId = file().find((t) => (t.formerIds || []).includes(A)).id;
  r.check('Change date gives the ticket a new ID and remembers the old one', newId.startsWith(want), newId);
  await until(`!!document.querySelector('form[aria-label=Ticket]') && document.querySelector('form[aria-label=Ticket] h2').textContent.includes(${q(newId)})`, 'form on the new id');
  r.check('the ticket form follows the new ID', true);
  r.check('the file is valid at the end', validate(H.readJson('data/demo.json')).length === 0);
  await H.shot('timesheet');
  r.check('no JavaScript errors in the page', H.errors.length === 0, H.errors[0] || '');
} catch (e) { console.log('FAIL ' + e.message); r.fail(); }
finally { H.finish(); }
process.exit(r.failed ? 1 : 0);
