/* The equality used by the cloud round trip (ticket 02, option A). canonical(data) returns a plain value with every key
 * sorted, so two Data files are the same exactly when their canonical values are deepEqual. Applied to BOTH sides:
 *   - object key order is ignored;
 *   - an optional field (columns.js `optional`) that is null is the same as an absent one;
 *   - for the lists ticket `log`, flow `notes`, card `docs`, department `members` and the root `flowLinks`, an empty list is the same as an absent one.
 * Nothing else is normalised: array order, numbers, strings and the nulls of always-present fields must match exactly. */
import { KINDS } from './columns.js';

const EMPTY_OK = { ticket: ['log'], flow: ['notes'], card: ['docs'], department: ['members'] };
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;

function entry(kind, o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return sortKeys(o);
  const k = KINDS[kind], out = {};
  for (const key of Object.keys(o).sort()) {
    const v = o[key];
    if ((k.optional || []).includes(key) && v == null) continue;
    if ((EMPTY_OK[kind] || []).includes(key) && Array.isArray(v) && !v.length) continue;
    const child = k.lists?.[key];
    out[key] = child && Array.isArray(v) ? v.map((x) => entry(child, x)) : sortKeys(v);
  }
  if (kind === 'removal') {
    const ek = k.entryKind[o.kind];
    if (ek && 'entry' in out) out.entry = entry(ek, o.entry);
    if (Array.isArray(out.links)) out.links = out.links.map((x) => (x && typeof x === 'object' && 'link' in x ? { ...sortKeys(x), link: entry('link', x.link) } : sortKeys(x)));
    if (Array.isArray(out.flowLinks)) out.flowLinks = out.flowLinks.map((x) => entry('flowLink', x));
  }
  return out;
}

export function canonical(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return sortKeys(d);
  const m = KINDS.map, out = {};
  for (const key of Object.keys(d).sort()) {
    const v = d[key];
    if (key === 'flowLinks' && (v == null || (Array.isArray(v) && !v.length))) continue;
    if (key === 'tickets' && v && typeof v === 'object') { out.tickets = { ...sortKeys({ ...v, items: undefined }), items: Array.isArray(v.items) ? v.items.map((x) => entry('ticket', x)) : v.items }; if (out.tickets.items === undefined) delete out.tickets.items; continue; }
    const child = m.lists[key];
    out[key] = child && Array.isArray(v) ? v.map((x) => entry(child, x)) : sortKeys(v);
  }
  return out;
}
