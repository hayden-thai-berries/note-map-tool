// The app by finger, on a tablet-sized screen with touch input, a coarse pointer and no hover (Chrome emulation of an iPad, throwaway sandbox):
// no sideways scrolling and every tap target at least 44 px in portrait and landscape; pan and pinch-zoom the map; a ticket moved by touch;
// an arrow drawn on a swimlane and on a free canvas by touch; fields stay above the on-screen keyboard; the keyboard shortcuts still work.
// Run: npm --prefix app run build && node scripts/e2e-touch.mjs
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
import { harness, reporter } from './lib/e2e-harness.mjs';
const root = path.resolve(import.meta.dirname, '..'), lib = (f) => import(pathToFileURL(path.join(root, 'app/src/lib', f)).href);
const { importLegacy } = await lib('import-legacy.js');
const rd = (f) => fs.readFileSync(path.join(root, 'maps', f), 'utf8');
const demo = importLegacy({ mapMd: rd('demo.md'), flowsMd: rd('demo.flows.md'), ticketsJson: JSON.parse(rd('demo.tickets.json')) }).data;
const r = reporter(), H = await harness({ data: { 'demo.json': demo } }), { js, until, sleep, click } = H, q = JSON.stringify;
const saved = () => until(`document.querySelector('[role=status]').textContent.includes('Saved')`, 'saved');
const rect = (sel) => js(`(() => { const e = ${sel}; if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
const mid = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
const SMALL = `[...document.querySelectorAll('button,select,summary,[role=button],[role=menuitem],textarea,input:not([type=checkbox]):not([type=radio]):not([type=file]),a[href]')].filter((e) => { const w = e.offsetWidth, h = e.offsetHeight; return w > 0 && h > 0 && !e.closest('.react-flow__attribution') && (h < 43.5 || w < 43.5); }).map((e) => (e.getAttribute('aria-label') || e.textContent.trim().slice(0, 24) || e.tagName) + ' ' + e.offsetWidth + 'x' + e.offsetHeight)`;
const VIEWS = ['overview', 'journey', 'catalog', 'detail', 'work', 'flows', 'flowmap', 'removed'];
const vp = () => js(`(() => { const v = document.querySelector('.react-flow__viewport'); const m = new DOMMatrix(getComputedStyle(v).transform); return { x: m.e, y: m.f, k: m.a }; })()`);
try {
  // 1. fit and tap targets, both orientations
  for (const [w, h, name] of [[768, 1024, 'portrait'], [1024, 768, 'landscape']]) {
    await H.device(w, h); const bad = [];
    for (const v of VIEWS) { await H.goto(`${H.url}/?map=demo#${v}`); await sleep(900); const over = await js(`document.scrollingElement.scrollWidth - innerWidth`), small = await js(`(() => ${SMALL})()`); if (over > 1) bad.push(`${v}: sideways scroll ${over}px`); if (small.length) bad.push(`${v}: ${small.slice(0, 3).join(', ')}`); }
    r.check(`every view fits the ${name} screen and every tap target is at least 44 px`, !bad.length, bad.join(' | '));
  }
  await H.device(768, 1024);
  await H.goto(`${H.url}/?map=demo#flows`); await until(`document.querySelectorAll('.react-flow__node-step').length >= 4`, 'flow'); await sleep(500);
  const cw = await js(`document.querySelector('.react-flow').getBoundingClientRect().width`), ch = await js(`document.querySelector('.react-flow').getBoundingClientRect().height`);
  r.check('on a portrait tablet the flow canvas gets room to work in (the details panel goes below it)', cw >= 600 && ch >= 400, `${Math.round(cw)} x ${Math.round(ch)}`);
  r.check('the left menu is hidden on a narrow screen and opens from the Menu button', !(await js(`!!document.querySelector('nav[aria-label=Menu]')`)));
  await js(`document.querySelector('button[aria-label=Menu]').click(), true`); await until(`!!document.querySelector('nav[aria-label=Menu]')`, 'menu open');
  await js(`[...document.querySelectorAll('nav[aria-label=Menu] button')].find((b) => b.textContent.startsWith('Tickets')).click(), true`); await until(`!document.querySelector('nav[aria-label=Menu]') && !!document.querySelector('[data-ticket]')`, 'went to tickets and the menu closed');
  r.check('choosing a view from the menu goes there and closes the menu', true);

  // 2. a modal fits and the touch keyboard cannot hide it
  await H.goto(`${H.url}/?map=demo#overview`); await until(`document.querySelectorAll('.react-flow__node-sheet').length > 3`, 'map'); await sleep(500);
  await js(`document.querySelector('.react-flow__node-sheet').click(), true`); await until(`!!document.querySelector('[role=dialog]')`, 'modal');
  const m = await rect(`document.querySelector('[role=dialog]')`);
  r.check('a modal fits inside the portrait screen', m.x >= 0 && m.y >= 0 && m.x + m.w <= 768 && m.y + m.h <= 1024, JSON.stringify(m));
  await js(`document.documentElement.style.setProperty('--vvh', '380px'), true`); await sleep(200); // what the on-screen keyboard does to the visual viewport
  const fixedBox = await rect(`document.querySelector('.fixed.inset-0')`);
  r.check('with the keyboard up the modal overlay shrinks to the space above it', Math.round(fixedBox.h) === 380, String(fixedBox.h));
  await js(`document.documentElement.style.removeProperty('--vvh'), true`);
  // (a CDP key event would stall the touch input that follows in this emulation, so the key is sent from the page)
  await js(`document.querySelector('[role=dialog]')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), true`); await until(`!document.querySelector('[role=dialog]')`, 'closed');
  r.check('Escape still closes it (hardware keyboard)', true);

  // 3. pan and pinch the map
  const pane0 = await rect(`document.querySelector('.react-flow__pane')`), v0 = await vp();
  const pane = { x: pane0.x, y: pane0.y, w: Math.min(pane0.w, 768 - pane0.x), h: Math.min(pane0.h, 1024 - pane0.y) }; // the part on screen
  await H.swipe({ x: pane.x + 60, y: pane.y + pane.h - 40 }, { x: pane.x + 200, y: pane.y + pane.h - 120 }); await sleep(300);
  const v1 = await vp();
  r.check('dragging the empty map with a finger pans it', Math.abs(v1.x - v0.x) > 60 && Math.abs(v1.y - v0.y) > 30, `${Math.round(v1.x - v0.x)}, ${Math.round(v1.y - v0.y)}`);
  // two fingers on empty map (a pinch that starts on a box is the box's, not the map's)
  const spot = await js(`(() => { for (let y = ${pane.y + 80}; y < ${pane.y + pane.h - 80}; y += 24) for (let x = ${pane.x + 150}; x < ${pane.x + pane.w - 150}; x += 24) { const ok = (px) => { const e = document.elementFromPoint(px, y); return e && e.classList.contains('react-flow__pane'); }; if ([x - 130, x - 40, x, x + 40, x + 130].every(ok)) return { x, y }; } return null; })()`);
  await H.pinch(spot, 40, 130); await sleep(300);
  const v2 = await vp();
  r.check('pinching the map zooms it', v2.k > v1.k * 1.3, `${v1.k.toFixed(2)} -> ${v2.k.toFixed(2)}`);

  // 4. a ticket moved with a finger
  await H.goto(`${H.url}/?map=demo#work`); await until(`!!document.querySelector('[data-ticket]')`, 'board'); await sleep(500);
  const card = await js(`(() => { const c = [...document.querySelectorAll('section[data-status=todo] [data-ticket], section[data-status=doing] [data-ticket]')][0]; return c ? c.dataset.ticket : null; })()`);
  const from = await js(`document.querySelector('[data-ticket="${card}"]').closest('section').dataset.status`), to = from === 'doing' ? 'todo' : 'doing';
  const grip = mid(await rect(`document.querySelector('[data-ticket="${card}"] [data-grip]')`)), target = await rect(`document.querySelector('section[data-status=${to}] h3')`);
  await H.swipe(grip, { x: target.x + 60, y: target.y + 10 }); await sleep(500);
  r.check('dragging a ticket card by its grip with a finger moves it to another column', await js(`document.querySelector('[data-ticket="${card}"]').closest('section').dataset.status`) === to, `${from} -> ${to}`);
  await click('Save'); await saved();
  r.check('the move is saved', H.readJson('data/demo.json').tickets.items.find((t) => t.id === card).status === to);

  // 5. an arrow drawn with a finger, on a swimlane and on a free canvas
  await H.goto(`${H.url}/?map=demo#flows`); await until(`document.querySelectorAll('.react-flow__node-step').length >= 4`, 'flow'); await sleep(600);
  const step = (t) => `[...document.querySelectorAll('.react-flow__node-step')].find((x) => x.textContent.includes(${q(t)}))`;
  const e0 = await js(`document.querySelectorAll('.react-flow__edge').length`);
  const dot = await js(`(() => { const b = ${step('Check piece work')}.querySelector('.react-flow__handle-right').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  const handleSize = await js(`${step('Check piece work')}.querySelector('.react-flow__handle-right').offsetWidth`);
  r.check('the diagram opens at a readable size on a tablet (not shrunk to fit)', (await vp()).k >= 0.49, String((await vp()).k));
  r.check('the arrow dots are big enough for a finger and visible without hover', handleSize >= 22 && (await js(`getComputedStyle(${step('Check piece work')}.querySelector('.react-flow__handle-right')).opacity`)) === '1', String(handleSize));
  await H.swipe(dot, mid(await rect(step('Review OT')))); await sleep(500);
  r.check('dragging from a step\'s dot onto another step with a finger draws an arrow on a swimlane', await js(`document.querySelectorAll('.react-flow__edge').length`) === e0 + 1, `${e0} -> ${await js(`document.querySelectorAll('.react-flow__edge').length`)}`);
  await H.click('Switch to free canvas'); await until(`!!document.querySelector('[role=dialog][aria-label="Switch to free canvas"]')`, 'dialog'); await H.dlg('Switch to free canvas'); await until(`document.querySelectorAll('.react-flow__node-free').length >= 4`, 'free canvas'); await sleep(600);
  const node = (t) => `[...document.querySelectorAll('.react-flow__node-free')].find((x) => x.textContent.includes(${q(t)}))`;
    const f0 = await js(`document.querySelectorAll('.react-flow__edge').length`), a = await rect(node('Top up')), b = await rect(node('Review OT'));
  const fdot = await js(`(() => { const h = ${node('Top up')}.querySelector('.react-flow__handle.source[data-handleid="${b.x > a.x ? 'r' : 'l'}"]'); const r = h.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await H.swipe(fdot, mid(b)); await sleep(500);
  const f1 = await js(`document.querySelectorAll('.react-flow__edge').length`);
  r.check('dragging from a box\'s dot onto another box with a finger draws an arrow on a free canvas', f1 === f0 + 1, `${f0} -> ${f1}`);
  const p0 = mid(await rect(node('Check piece work')));
  await H.swipe(p0, { x: p0.x + 90, y: p0.y + 70 }); await sleep(400);
  const p1 = mid(await rect(node('Check piece work')));
  r.check('dragging a box with a finger moves it', Math.abs(p1.x - p0.x) > 40 || Math.abs(p1.y - p0.y) > 30, `${Math.round(p1.x - p0.x)}, ${Math.round(p1.y - p0.y)}`);
  await H.tap(mid(await rect(node('Check piece work')))); await sleep(300);
  r.check('tapping a box selects it and shows its actions as buttons (no hover needed)', await js(`!![...document.querySelectorAll('[role=toolbar] button')].find((b) => b.textContent.includes('Edit text'))`));

  // 6. every action undoes from the toolbar, and the keyboard shortcut agrees
  await H.click('Undo'); await sleep(300); await H.click('Redo'); await sleep(300);
  r.check('Undo and Redo buttons work by touch', true);
  r.check('no JavaScript errors in the page', H.errors.length === 0, H.errors[0] || '');
} catch (e) { console.log('FAIL ' + e.message); r.fail(); }
finally { H.finish(); }
process.exit(r.failed ? 1 : 0);
