// Ticket 08: AI in the web build (ADR 0006, ADR 0003 update). Written before the code.
// webAi({ kv, fetch }) has the same shape as the native Platform's ai: status, test, send, settings, configure, remove, canConfigure.
// kv is async { get(k), set(k, v), del(k) } (browser storage in the app, a Map here); fetch is injected so no network is used.
// Run: node --test scripts/test-web-ai.mjs
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const lib = (f) => import(pathToFileURL(path.join(import.meta.dirname, '../app/src/lib', f)).href);
const { webAi } = await lib('ai-web.js'), { PROVIDERS, MAX_OUT_TOKENS } = await lib('ai-providers.js');

const KEY = 'sk-test-SECRET-1234abcd';
const memKv = () => { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, del: async (k) => { m.delete(k); } }; };
/* a fake provider: records every request, answers like DeepSeek or Claude would */
function fakeFetch({ status = 200, text = 'Hello', throws = null } = {}) {
  const calls = [];
  const f = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (throws) throw new Error(throws);
    const isClaude = url.includes('anthropic');
    const json = isClaude ? { content: [{ type: 'text', text }] } : { choices: [{ message: { content: text } }] };
    return { ok: status < 400, status, json: async () => json, text: async () => JSON.stringify(json) };
  };
  f.calls = calls; return f;
}
const noKey = (x) => assert.ok(!JSON.stringify(x ?? null).includes(KEY) && !JSON.stringify(x ?? null).includes('SECRET'), 'the key leaked: ' + JSON.stringify(x));

test('the provider list is the same as the native core\'s (src-tauri/src/ai.rs)', () => {
  const rs = fs.readFileSync(path.join(import.meta.dirname, '../src-tauri/src/ai.rs'), 'utf8');
  const native = [...rs.matchAll(/Provider \{ name: "(\w+)", label: "([^"]+)", base: "([^"]+)", model: "([^"]+)" \}/g)].map((m) => ({ name: m[1], label: m[2], base: m[3], model: m[4] }));
  assert.equal(native.length, 2);
  assert.deepEqual(PROVIDERS.map(({ name, label, base, model }) => ({ name, label, base, model })), native);
  assert.equal(MAX_OUT_TOKENS, +/MAX_OUT_TOKENS: u32 = (\d+)/.exec(rs)[1]);
});

test('off until a provider and a key are set; status never holds the key', async () => {
  const kv = memKv(), ai = webAi({ kv, fetch: fakeFetch() });
  assert.equal(ai.canConfigure, true);
  let st = await ai.status(); assert.equal(st.on, false); assert.match(st.problem, /AI settings/);
  await ai.configure({ provider: 'deepseek', key: KEY, model: '' });
  st = await ai.status(); assert.deepEqual({ on: st.on, provider: st.provider, label: st.label }, { on: true, provider: 'deepseek', label: 'DeepSeek' });
  noKey(st);
});

test('settings show the provider, the model and only the last 4 characters of the key', async () => {
  const ai = webAi({ kv: memKv(), fetch: fakeFetch() });
  await ai.configure({ provider: 'claude', key: KEY, model: 'claude-x' });
  const s = await ai.settings();
  assert.deepEqual(s, { provider: 'claude', model: 'claude-x', hasKey: true, keyHint: 'abcd' });
  await ai.configure({ provider: 'deepseek', key: '', model: '' });          // empty key: keep the stored one
  assert.equal((await ai.settings()).hasKey, true);
  assert.equal((await ai.settings()).model, null);
});

test('a provider outside the list is refused and never called', async () => {
  const f = fakeFetch(), ai = webAi({ kv: memKv(), fetch: f });
  await assert.rejects(() => ai.configure({ provider: 'evil', key: KEY }), /Claude or DeepSeek/);
  assert.equal(f.calls.length, 0);
});

test('send goes only to the fixed address of the chosen provider, with the key in the header, and returns only the answer', async () => {
  for (const [provider, url, header] of [['deepseek', 'https://api.deepseek.com/chat/completions', 'Authorization'], ['claude', 'https://api.anthropic.com/v1/messages', 'x-api-key']]) {
    const f = fakeFetch({ text: 'An answer' }), ai = webAi({ kv: memKv(), fetch: f });
    await ai.configure({ provider, key: KEY });
    const r = await ai.send({ system: 'You are helpful.', user: 'Hi', maxTokens: 100 });
    assert.deepEqual(r, { ok: true, text: 'An answer', provider, label: provider === 'claude' ? 'Claude' : 'DeepSeek' });
    assert.equal(f.calls.length, 1); assert.equal(f.calls[0].url, url);
    const h = f.calls[0].init.headers; assert.ok(Object.values(h).some((v) => String(v).includes(KEY)), `${provider}: key in ${header}`);
    assert.ok(header in h || header.toLowerCase() in h);
    if (provider === 'claude') assert.equal(h['anthropic-dangerous-direct-browser-access'], 'true', 'Claude needs this header for calls from a browser');
    assert.equal(f.calls[0].body.max_tokens, 100);
    assert.ok(!JSON.stringify(f.calls[0].body).includes(KEY), 'the key is never in the body');
  }
});

test('the token cap and the request size limits hold', async () => {
  const f = fakeFetch(), ai = webAi({ kv: memKv(), fetch: f });
  await ai.configure({ provider: 'deepseek', key: KEY });
  await ai.send({ system: 's', user: 'u', maxTokens: 999999 });
  assert.equal(f.calls[0].body.max_tokens, MAX_OUT_TOKENS);
  for (const bad of [{ system: '', user: 'u' }, { system: 's', user: '  ' }, { system: 'x'.repeat(20_001), user: 'u' }, { system: 's', user: 'x'.repeat(60_001) }]) {
    const r = await ai.send(bad); assert.equal(r.ok, false); assert.match(r.error, /not understood/);
  }
  assert.equal(f.calls.length, 1, 'refused requests are never sent');
});

test('errors are plain sentences and never contain the key', async () => {
  const cases = [[{ status: 401 }, /refused the API key/], [{ status: 429 }, /too many requests|no credit/], [{ status: 500 }, /error \(HTTP 500\)/], [{ throws: `network down for ${KEY}` }, /Could not reach/], [{ text: '   ' }, /empty answer/]];
  for (const [opt, re] of cases) {
    const ai = webAi({ kv: memKv(), fetch: fakeFetch(opt) });
    await ai.configure({ provider: 'deepseek', key: KEY });
    const r = await ai.send({ system: 's', user: 'u' });
    assert.equal(r.ok, false); assert.match(r.error, re); noKey(r);
  }
});

test('test() sends one tiny request with no map data', async () => {
  const f = fakeFetch({ text: 'OK' }), ai = webAi({ kv: memKv(), fetch: f });
  await ai.configure({ provider: 'deepseek', key: KEY });
  const r = await ai.test(); assert.equal(r.ok, true); noKey(r);
  assert.ok(f.calls[0].body.max_tokens <= 16);
});

test('remove forgets the key and the provider', async () => {
  const kv = memKv(), ai = webAi({ kv, fetch: fakeFetch() });
  await ai.configure({ provider: 'deepseek', key: KEY }); await ai.remove();
  assert.equal((await ai.status()).on, false);
  assert.deepEqual(await ai.settings(), { provider: null, model: null, hasKey: false, keyHint: null });
  assert.ok(![...kv.m.values()].some((v) => JSON.stringify(v).includes(KEY)), 'nothing of the key is left');
});

test('the key is never written into the Data folder', async () => {
  const { memoryFolder, fakeClock, openFolder, DB } = await import('./lib/store-fixtures.mjs');
  const { emptyData } = await lib('schema.js');
  const kv = memKv(), ai = webAi({ kv, fetch: fakeFetch() }); await ai.configure({ provider: 'deepseek', key: KEY });
  const folder = memoryFolder(), st = await openFolder(folder, fakeClock()); await st.create('m', emptyData('A')); await st.flush();
  for (const [p, bytes] of folder.files) assert.ok(!Buffer.from(bytes).includes(KEY), `${p} holds the key`);
});
