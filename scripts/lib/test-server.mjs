// TEST INFRASTRUCTURE ONLY. A tiny Node server that stands in for the desktop app's native core during browser end-to-end runs:
// it serves the built app (app/dist) and answers the same storage and AI jobs the Rust core does, over a throwaway sandbox folder.
// The folder layout is the Map folder's (data/<name>.json, data/.history/<name>.json/<snapshots>, data/.ai.json stands in for the keychain).
// It is not shipped and is never used with real maps. Mirrors src-tauri/src/store.rs and ai.rs.
import fs from 'node:fs'; import path from 'node:path'; import http from 'node:http'; import crypto from 'node:crypto';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.wasm': 'application/wasm' };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const NAME = /^[\w-][\w.-]*$/, LISTS = ['departments', 'sheets', 'links', 'flows', 'removed'];
const stamp = () => { const d = new Date(), p = (n, w = 2) => String(n).padStart(w, '0'); return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}${p(d.getUTCMilliseconds(), 3)}${p(process.hrtime()[1] % 1e6, 6)}`; };
const PROVIDERS = { claude: { label: 'Claude', base: 'https://api.anthropic.com', model: 'claude-sonnet-5-5' }, deepseek: { label: 'DeepSeek', base: 'https://api.deepseek.com', model: 'deepseek-flash' } };

export function startTestServer({ root, port, dist, web = false }) {
  const dataDir = path.join(root, 'data'), cfgPath = path.join(dataDir, '.ai.json');
  const json = (res, code, obj, h = {}) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...h }); res.end(b); };
  const ls = (dir, f) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => f(n) && !n.startsWith('.') && NAME.test(n)).sort() : []);
  const aiCfg = () => { try { const c = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); return PROVIDERS[c.provider] && typeof c.apiKey === 'string' && c.apiKey.trim() ? c : null; } catch { return null; } };
  async function complete(cfg, system, user, maxTokens) {
    const p = PROVIDERS[cfg.provider], base = (cfg.baseUrl || p.base).replace(/\/$/, ''), model = cfg.model || p.model;
    const claude = cfg.provider === 'claude';
    const r = await fetch(base + (claude ? '/v1/messages' : '/chat/completions'), { method: 'POST', headers: { 'Content-Type': 'application/json', ...(claude ? { 'x-api-key': cfg.apiKey, 'anthropic-version': '2023-06-01' } : { Authorization: 'Bearer ' + cfg.apiKey }) },
      body: JSON.stringify(claude ? { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] } : { model, max_tokens: maxTokens, stream: false, thinking: { type: 'disabled' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) }).catch(() => null);
    if (!r) throw new Error('Could not reach the provider.');
    if (r.status === 401 || r.status === 403) throw new Error(`The provider refused the API key (HTTP ${r.status}). Check the key in AI settings.`);
    if (!r.ok) throw new Error(`The provider answered with an error (HTTP ${r.status}).`);
    const d = await r.json(); const text = claude ? (d.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('') : d.choices?.[0]?.message?.content || '';
    if (!text.trim()) throw new Error('The provider returned an empty answer.');
    return text;
  }
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname);
    const body = await new Promise((ok) => { const c = []; req.on('data', (d) => c.push(d)); req.on('end', () => ok(Buffer.concat(c))); });
    try {
      if (!web && p.startsWith('/api/')) {
        if (p === '/api/data') return json(res, 200, ls(dataDir, (n) => n.endsWith('.json')));
        if (p === '/api/maps') return json(res, 200, ls(path.join(root, 'maps'), (n) => n.endsWith('.md') && !n.endsWith('.flows.md')));
        let m = /^\/api\/snapshots\/([\w-][\w.-]*)(?:\/([\w.-]+))?$/.exec(p);
        if (m) { const dir = path.join(dataDir, '.history', m[1] + '.json'); if (!m[2]) return json(res, 200, fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().reverse() : []); const f = path.join(dir, m[2]); return fs.existsSync(f) ? (res.writeHead(200), res.end(fs.readFileSync(f))) : (res.writeHead(404), res.end()); }
        if (p === '/api/ai/status') { const c = aiCfg(); return json(res, 200, c ? { on: true, provider: c.provider, label: PROVIDERS[c.provider].label } : { on: false, provider: null, label: null, problem: 'AI is not set up. Open AI settings, choose Claude or DeepSeek and paste your API key.' }); }
        if (p === '/api/ai/settings') { let c = null; try { c = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch { /* none */ } return json(res, 200, { provider: c?.provider || null, model: c?.model || null, hasKey: !!aiCfg() }); }
        if (p === '/api/ai/configure' && req.method === 'POST') { const b = JSON.parse(body.toString()); let old = {}; try { old = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch { /* none */ } fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(cfgPath, JSON.stringify({ ...old, provider: b.provider, apiKey: b.key || old.apiKey || '', model: b.model || undefined })); return json(res, 200, {}); }
        if (p === '/api/ai/remove' && req.method === 'POST') { fs.rmSync(cfgPath, { force: true }); return json(res, 200, {}); }
        if (p === '/api/ai/test' || p === '/api/ai/send') {
          const c = aiCfg(); if (!c) return json(res, 200, { ok: false, error: 'AI is not set up.' });
          const b = p === '/api/ai/send' ? JSON.parse(body.toString()) : { system: 'Reply with the single word OK.', user: 'Say OK.', maxTokens: 16 };
          try { const text = await complete(c, b.system, b.user, Math.min(b.maxTokens || 4000, 4000)); return json(res, 200, { ok: true, text, provider: c.provider, label: PROVIDERS[c.provider].label }); } catch (e) { return json(res, 200, { ok: false, error: e.message.replaceAll(c.apiKey, '***') }); }
        }
        res.writeHead(404); return res.end();
      }
      let m = !web && /^\/(maps|data)\/([\w.-]+\.(?:md|json))$/.exec(p);
      if (m && req.method === 'GET') { const f = path.join(root, m[1], m[2]); if (m[2].startsWith('.') || !fs.existsSync(f)) { res.writeHead(404); return res.end(); } const b = fs.readFileSync(f); res.writeHead(200, { 'X-Content-Hash': sha(b), 'Access-Control-Expose-Headers': 'X-Content-Hash', 'Cache-Control': 'no-store' }); return res.end(b); }
      if (m && req.method === 'PUT') {
        if (m[1] !== 'data' || m[2].startsWith('.')) { res.writeHead(403); return res.end(); }
        let d; try { d = JSON.parse(body.toString()); } catch { res.writeHead(400); return res.end(); }
        if (!(Number.isInteger(d?.schemaVersion) && LISTS.every((k) => Array.isArray(d[k])) && Array.isArray(d.tickets?.items))) { res.writeHead(400); return res.end(); }
        fs.mkdirSync(dataDir, { recursive: true }); const f = path.join(dataDir, m[2]), exists = fs.existsSync(f), base = req.headers['x-base-hash'];
        if (req.headers['x-map-create'] === '1' && exists) { res.writeHead(409); return res.end(); }
        if (exists && base && req.headers['x-force'] !== '1' && base !== sha(fs.readFileSync(f))) return json(res, 409, { error: 'changed' });
        if (exists) { const dir = path.join(dataDir, '.history', m[2]); fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(f, path.join(dir, `${m[2].replace(/\.json$/, '')}-${stamp()}.json`)); for (const o of fs.readdirSync(dir).sort().slice(0, -20)) fs.rmSync(path.join(dir, o)); fs.copyFileSync(f, f + '.bak'); }
        fs.writeFileSync(f + '.tmp', body); fs.renameSync(f + '.tmp', f);
        res.writeHead(204, { 'X-Content-Hash': sha(body), 'Access-Control-Expose-Headers': 'X-Content-Hash' }); return res.end();
      }
      const file = path.join(dist, p === '/' ? 'index.html' : p);
      if (file.startsWith(dist) && fs.existsSync(file) && fs.statSync(file).isFile()) { res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); return res.end(fs.readFileSync(file)); }
      res.writeHead(404); res.end();
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok(srv)));
}
