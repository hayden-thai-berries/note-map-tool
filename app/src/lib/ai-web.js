/* AI in the web build: a JavaScript port of src-tauri/src/ai.rs. The key lives in `kv` (browser storage for this origin, never the Data folder),
 * is sent only to the chosen provider's fixed address, and is never returned to the page except as its last 4 characters.
 * kv is async { get(k), set(k, v), del(k) }; fetch is injected so tests need no network. */
import { PROVIDERS, MAX_OUT_TOKENS, MAX_SYSTEM_CHARS, MAX_USER_CHARS, provider } from './ai-providers.js';

const KEY = 'ai-key', CFG = 'ai-config';
const scrub = (text, key) => (key ? String(text).split(key).join('***') : String(text));
const len = (s) => [...s].length;

export function webAi({ kv, fetch }) {
  const config = async () => { const c = await kv.get(CFG); return c && provider(c.provider) ? c : null; };
  const key = async () => { const k = await kv.get(KEY); return typeof k === 'string' && k.trim() ? k : null; };

  async function status() {
    const c = await config(), p = c && provider(c.provider);
    const off = (problem) => ({ on: false, provider: null, label: null, problem });
    if (!p) return off('AI is not set up. Open AI settings, choose Claude or DeepSeek and paste your API key.');
    if (!(await key())) return { ...off('There is no API key yet. Open AI settings and paste your key.'), provider: p.name, label: p.label };
    return { on: true, provider: p.name, label: p.label };
  }

  async function complete(p, model, k, system, user, maxTokens) {
    const claude = p.name === 'claude';
    const url = claude ? `${p.base}/v1/messages` : `${p.base}/chat/completions`;
    const headers = claude
      ? { 'Content-Type': 'application/json', 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
      : { 'Content-Type': 'application/json', Authorization: `Bearer ${k}` };
    const body = claude
      ? { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }
      : { model, max_tokens: maxTokens, stream: false, thinking: { type: 'disabled' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
    let res;
    try { res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }); }
    catch (e) { throw new Error(`Could not reach the provider: ${scrub(e?.message ?? e, k)}`); }
    if (!res.ok) {
      const c = res.status;
      throw new Error(c === 401 || c === 403 ? `The provider refused the API key (HTTP ${c}). Check the key in AI settings.`
        : c === 429 ? 'The provider says too many requests or no credit left (HTTP 429).' : `The provider answered with an error (HTTP ${c}).`);
    }
    let data; try { data = await res.json(); } catch { throw new Error("The provider's answer was not understood."); }
    const text = claude
      ? (Array.isArray(data?.content) ? data.content.filter((b) => b?.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('') : '')
      : (typeof data?.choices?.[0]?.message?.content === 'string' ? data.choices[0].message.content : '');
    if (!text.trim()) throw new Error('The provider returned an empty answer.');
    return text;
  }

  async function send({ system, user, maxTokens } = {}) {
    try {
      const st = await status();
      if (!st.on) return { ok: false, error: st.problem };
      if (typeof system !== 'string' || typeof user !== 'string' || !system.trim() || !user.trim() || len(system) > MAX_SYSTEM_CHARS || len(user) > MAX_USER_CHARS) return { ok: false, error: 'The request was not understood.' };
      const c = await config(), p = provider(c.provider), k = await key();
      const model = (typeof c.model === 'string' && c.model.trim()) || p.model;
      const limit = Number.isFinite(maxTokens) && maxTokens > 0 && maxTokens <= MAX_OUT_TOKENS ? Math.floor(maxTokens) : MAX_OUT_TOKENS;
      try { return { ok: true, text: await complete(p, model, k, system, user, limit), provider: p.name, label: p.label }; }
      catch (e) { return { ok: false, error: scrub(e.message, k) }; }
    } catch (e) { return { ok: false, error: e.message }; }
  }

  return {
    canConfigure: true,
    status,
    send,
    async test() { const r = await send({ system: 'Reply with the single word OK.', user: 'Say OK.', maxTokens: 16 }); return r.ok ? { ok: true, label: r.label } : { ok: false, error: r.error }; },
    async settings() {
      const c = await config(), k = await key();
      return { provider: c ? c.provider : null, model: c?.model || null, hasKey: !!k, keyHint: k ? k.trim().slice(-4) : null };
    },
    async configure({ provider: name, key: k, model } = {}) {
      if (!provider(name)) throw new Error('Choose Claude or DeepSeek.');
      const nk = typeof k === 'string' ? k.trim() : '';
      if (nk) await kv.set(KEY, nk);
      const m = typeof model === 'string' ? model.trim() : '';
      await kv.set(CFG, { provider: name, model: m || null });
    },
    async remove() { await kv.del(KEY); await kv.del(CFG); },
  };
}
export { PROVIDERS };
