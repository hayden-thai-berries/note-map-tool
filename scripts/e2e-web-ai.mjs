// AI settings on the REAL web Platform (no server, Data folder = OPFS test directory) against a fake provider.
// The provider's address (https://api.deepseek.com/*) is intercepted in the browser with CDP Fetch.fulfillRequest: no real network, no real key.
// Run: npm --prefix app run build && node scripts/e2e-web-ai.mjs
import { harness, reporter } from './lib/e2e-harness.mjs';
const KEY = 'sk-e2e-secret-98765', r = reporter(), seen = [];
const H = await harness({ web: true, testDirectory: true }), { js, until, send } = H;
const dlg = `document.querySelector('[role=dialog][aria-label=AI]')`;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
const cors = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Content-Type', value: 'application/json' }];
H.on('Fetch.requestPaused', async (p) => {
  const id = p.requestId;
  if (p.request.method === 'OPTIONS') return send('Fetch.fulfillRequest', { requestId: id, responseCode: 204, responseHeaders: cors });
  const auth = p.request.headers.Authorization || p.request.headers.authorization;
  seen.push({ url: p.request.url, auth });
  const ok = auth === `Bearer ${KEY}`;
  send('Fetch.fulfillRequest', { requestId: id, responseCode: ok ? 200 : 401, responseHeaders: cors, body: b64({ choices: [{ message: { content: 'OK' } }] }) });
});
try {
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://api.deepseek.com/*' }] });
  await H.goto(`${H.url}/#overview`);
  await until(`document.body.textContent.includes('Start your first map')`, 'first-map screen');
  r.check('this is the real web Platform', await js(`window.__sheetsMapTestDirectory === true && !window.__sheetsMapPlatform`));
  await H.typeLabel('Title', 'AI Test'); await H.click('Create map'); await until(`document.body.textContent.includes('This map is empty')`, 'map opened');
  await js(`document.querySelector('[aria-label^="Map settings"]').click(), true`); await H.click('AI settings');
  await until(`!!${dlg} && !${dlg}.textContent.includes('Checking')`, 'AI panel');
  const form = `${dlg}.querySelector('[aria-label="AI settings"]')`;
  r.check('with no key the panel says Off and shows the settings form', await js(`${dlg}.textContent.includes('Off.') && !!${form}`));
  await H.choose('Provider', 'DeepSeek'); await H.type('API key', KEY); await js(`${form}.requestSubmit(), true`);
  await until(`${dlg}.textContent.includes('On.')`, 'on after Save');
  r.check('after Save the panel names the provider and shows only the last 4 characters', await js(`(() => { const t = ${dlg}.textContent; return t.includes('DeepSeek') && t.includes('8765') && !t.includes('98765'); })()`));
  r.check('the privacy notice names the provider', await js(`document.querySelector('[aria-label="AI notice"]').textContent.includes("DeepSeek's servers")`));
  r.check('the panel does not say keychain', await js(`!/keychain/i.test(${dlg}.textContent) && !/keychain/i.test(${dlg}.querySelector('[aria-label="API key"]').placeholder)`));
  r.check('the key field is emptied and the key is nowhere in the page', await js(`${form}.querySelector('[aria-label="API key"]').value === ''`) && !(await js(`document.documentElement.outerHTML`)).includes(KEY) && !(await js(`document.body.innerText`)).includes(KEY));
  await H.dlg('Test connection'); await until(`${dlg}.textContent.includes('Works')`, 'test passed');
  r.check('Test connection reaches the provider with the key and says it works', seen.length === 1 && seen[0].url === 'https://api.deepseek.com/chat/completions' && seen[0].auth === `Bearer ${KEY}`, JSON.stringify(seen.map((s) => s.url)));
  r.check('the page never shows the key after the test', !(await js(`document.documentElement.outerHTML`)).includes(KEY));
  r.check('the key is not in the Data folder', !(await js(`(async () => { const d = await navigator.storage.getDirectory(); for await (const [n, h] of d.entries()) { if (h.kind === 'file' && new TextDecoder('latin1').decode(await (await h.getFile()).arrayBuffer()).includes(${JSON.stringify(KEY)})) return true; } return false; })()`)));
  r.check('no JavaScript errors in the page', H.errors.length === 0, H.errors[0] || '');
} catch (e) { console.log('FAIL ' + e.message); r.fail(); }
finally { H.finish(); }
process.exit(r.failed ? 1 : 0);
