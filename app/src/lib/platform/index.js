/* The Platform: everything the app needs from the machine it runs on, behind one object chosen once at startup.
 *   storage: listMaps, load, loadLegacy, save, create   (docs/adr/0004)
 *   ai:      status, test, generate
 * No view or library module calls the network for storage or AI; they call platform(). */
import { serverPlatform } from './server.js';

let current = null;

/* Picked once, before the first render. For now there is only the local server. */
export async function initPlatform() {
  current = serverPlatform;
  return current;
}

export function platform() {
  if (!current) throw new Error('The platform has not been started yet.');
  return current;
}

/* tests and later platforms */
export function setPlatform(p) { current = p; }
