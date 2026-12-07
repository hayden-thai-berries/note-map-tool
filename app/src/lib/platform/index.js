/* The Platform: everything the app needs from the machine it runs on, behind one object chosen once at startup.
 *   storage: listMaps, load, loadLegacy, save, create   (docs/adr/0004)
 *   ai:      status, test, send
 * No view or library module calls the network for storage or AI; they call platform(). */
import { webPlatform } from './web.js';
import { isNative, nativePlatform } from './native.js';

let current = null;

/* Picked once, before the first render: the desktop app's native core when running inside it, otherwise the web Platform (a Data folder in the browser, web.js).
 * A test run may put its own Platform on window.__sheetsMapPlatform first (scripts/lib/test-platform.js). */
export async function initPlatform() {
  if (globalThis.__sheetsMapPlatform) current = globalThis.__sheetsMapPlatform;
  else current = isNative() ? await nativePlatform() : await webPlatform();
  return current;
}

export function platform() {
  if (!current) throw new Error('The platform has not been started yet.');
  return current;
}

/* tests and later platforms */
export function setPlatform(p) { current = p; }
