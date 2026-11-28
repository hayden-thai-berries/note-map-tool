/* The page's side of the AI setup: what is sent and where is the Platform's business (lib/platform). */
import { platform } from './platform/index.js';
import { getState } from './records.js';
import { AiError, buildRequest, parseAnswer, MAX_TEXT_CHARS } from './ai-flow-core.js';

export const aiStatus = () => platform().ai.status();
export const aiTest = () => platform().ai.test();

/* Build the request here (what is sent, from the open map), let the Platform add the key and call the provider, check the answer here.
 * Resolves to { ok: true, flow, label } or { ok: false, error }. Never throws. */
export async function aiGenerate(req) {
  try {
    const st = await platform().ai.status();
    if (!st.on) return { ok: false, error: st.problem || 'AI is off.' };
    const built = buildRequest(req, getState().data);
    const r = await platform().ai.send({ system: built.system, user: built.user, maxTokens: built.maxTokens });
    if (!r.ok) return { ok: false, error: r.error };
    return { ok: true, flow: parseAnswer(r.text, built.sheets, built.current, built.free), provider: r.provider, label: r.label };
  } catch (e) {
    return { ok: false, error: e instanceof AiError ? e.message : 'Could not reach the AI.' };
  }
}

/* the notice is shown once per provider, then remembered in this browser (it works without storage too, it just asks every time) */
const seenKey = (provider) => `ai-notice-seen:${provider}`;
export const noticeSeen = (provider) => { try { return localStorage.getItem(seenKey(provider)) === '1'; } catch { return false; } };
export const markNoticeSeen = (provider) => { try { localStorage.setItem(seenKey(provider), '1'); } catch { /* fine */ } };

export { MAX_TEXT_CHARS };

/* Said before anything is sent, and reused by Generate and Ask AI. */
export const aiNotice = (label) => `When you use AI, the text you write (your brief and draft, and the Department and Function descriptions it needs) leaves this computer and goes to ${label}'s servers. Member emails, tickets and other maps are never sent. Nothing is saved until you press Save.`;
