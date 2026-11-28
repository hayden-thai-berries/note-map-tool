/* The page's side of the AI setup: what is sent and where is the Platform's business (lib/platform). */
import { platform } from './platform/index.js';

export const aiStatus = () => platform().ai.status();
export const aiTest = () => platform().ai.test();
/* Resolves to { ok: true, flow, label } or { ok: false, error }. */
export const aiGenerate = (req) => platform().ai.generate(req);

/* the notice is shown once per provider, then remembered in this browser (it works without storage too, it just asks every time) */
const seenKey = (provider) => `ai-notice-seen:${provider}`;
export const noticeSeen = (provider) => { try { return localStorage.getItem(seenKey(provider)) === '1'; } catch { return false; } };
export const markNoticeSeen = (provider) => { try { localStorage.setItem(seenKey(provider), '1'); } catch { /* fine */ } };

export const MAX_TEXT_CHARS = 8000; // the same limit the server enforces on the brief and the draft

/* Said before anything is sent, and reused by Generate and Ask AI. */
export const aiNotice = (label) => `When you use AI, the text you write (your brief and draft, and the Department and Function descriptions it needs) leaves this computer and goes to ${label}'s servers. Member emails, tickets and other maps are never sent. Nothing is saved until you press Save.`;
