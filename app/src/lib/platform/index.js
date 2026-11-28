/* The Platform: everything the app needs from the machine it runs on, behind one object chosen once at startup.
 *   storage: listMaps, load, loadLegacy, save, create   (docs/adr/0004)
 *   ai:      status, test, send
 * No view or library module calls the network for storage or AI; they call platform(). */
import { browserPlatform } from './browser.js';
import { isNative, nativePlatform } from './native.js';

let current = null;

/* Picked once, before the first render: the desktop app's native core when running inside it, otherwise browser storage.
 * A test run may put its own Platform on window.__sheetsMapPlatform first (scripts/lib/test-platform.js). */
export async function initPlatform() {
  if (globalThis.__sheetsMapPlatform) current = globalThis.__sheetsMapPlatform;
  else current = isNative() ? await nativePlatform() : browserPlatform();
  return current;
}

export function platform() {
  if (!current) throw new Error('The platform has not been started yet.');
  return current;
}

/* tests and later platforms */
export function setPlatform(p) { current = p; }
