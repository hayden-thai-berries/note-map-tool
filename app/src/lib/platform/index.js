/* The Platform: everything the app needs from the machine it runs on, behind one object chosen once at startup.
 *   storage: listMaps, load, loadLegacy, save, create   (docs/adr/0004)
 *   ai:      status, test, generate
 * No view or library module calls the network for storage or AI; they call platform(). */
import { serverPlatform } from './server.js';
import { browserPlatform } from './browser.js';

let current = null;

/* Picked once, before the first render: the local server when it answers, browser storage otherwise (a static host answers /api/data with a web page, not a list). */
export async function initPlatform() {
  try {
    const r = await fetch('/api/data', { cache: 'no-store' });
    if (r.ok && Array.isArray(await r.json())) { current = serverPlatform; return current; }
  } catch { /* no server */ }
  current = browserPlatform();
  return current;
}

export function platform() {
  if (!current) throw new Error('The platform has not been started yet.');
  return current;
}

/* tests and later platforms */
export function setPlatform(p) { current = p; }
