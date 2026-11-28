/* Shared by every Platform: how a Data file is written, which names and files are acceptable, Snapshot naming. */
export const KEEP_SNAPSHOTS = 20;
export const dataText = (data) => JSON.stringify(data, null, 2) + '\n';

/* a map name is a plain file name: no folders, no parent references, never a dot-file */
export const validName = (name) => typeof name === 'string' && /^[\w-][\w.-]*$/.test(name) && !name.includes('..') && name.length <= 100;

const LISTS = ['departments', 'sheets', 'links', 'flows', 'removed'];
/* the same shape check server.py makes before it writes a Data file */
export function isDataFile(d) {
  return !!d && typeof d === 'object' && !Array.isArray(d) && Number.isInteger(d.schemaVersion) && LISTS.every((k) => Array.isArray(d[k]))
    && !!d.tickets && typeof d.tickets === 'object' && Array.isArray(d.tickets.items);
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* the id of a Snapshot sorts by time: UTC YYYYMMDDTHHMMSS + 9 digits (server.py uses the same shape) */
export function stamp(ms = Date.now()) {
  const d = new Date(ms), p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}${p(d.getUTCMilliseconds(), 3)}000000`;
}
/* an id such as "work-20261128T170746123456789.json" or a bare stamp -> Date, or null */
export function snapshotTime(id) {
  const m = /(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})/.exec(id);
  return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) : null;
}

/* Restore = save the Snapshot's contents. save() takes a Snapshot of the current state first, so a restore can itself be undone,
 * and it refuses when the Data file changed since baseHash. */
export async function restore(storage, name, id, baseHash) {
  const data = await storage.readSnapshot(name, id);
  if (!data) throw new Error('That Snapshot no longer exists.');
  const r = await storage.save(name, data, baseHash);
  return r.ok ? { ...r, data } : r;
}
