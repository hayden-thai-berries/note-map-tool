/* The allow-list of AI providers, in the same order and with the same values as src-tauri/src/ai.rs (scripts/test-web-ai.mjs checks they match).
 * Nothing outside this list is ever called. */
export const MAX_OUT_TOKENS = 4000;
export const MAX_SYSTEM_CHARS = 20000;
export const MAX_USER_CHARS = 60000;
export const PROVIDERS = [
  { name: 'claude', label: 'Claude', base: 'https://api.anthropic.com', model: 'claude-sonnet-5-5' },
  { name: 'deepseek', label: 'DeepSeek', base: 'https://api.deepseek.com', model: 'deepseek-flash' },
];
export const provider = (name) => PROVIDERS.find((p) => p.name === name) || null;
