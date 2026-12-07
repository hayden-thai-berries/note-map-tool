// The rich test map: every kind of Entry, built with the app's own operations, with one of each kind in Removed.
// Shared by test-platform.mjs and the local store tests (scripts/test-store*.mjs).
import path from 'node:path'; import { pathToFileURL } from 'node:url';
const lib = (f) => import(pathToFileURL(path.join(import.meta.dirname, '../../app/src/lib', f)).href);
const ops = await lib('ops.js'), { emptyData } = await lib('schema.js');

/* a map that uses every kind of Entry, built with the app's own operations, with one of each kind in Removed */
export function richMap() {
  const d = emptyData('Rich'), O = ops;
  const dep = O.addDepartment(d, 'Finance'), dep2 = O.addDepartment(d, 'Ops');
  O.addMember(d, dep, { name: 'Ann', role: 'lead', email: 'ann@x.test' }); O.addMember(d, dep, { name: 'Bob' });
  const sec = O.addSection(d, dep, 'Month end'), sec2 = O.addSection(d, dep, '');
  const s1 = O.addSheet(d, { name: 'Ledger', departmentId: dep, sectionId: sec }), s2 = O.addSheet(d, { name: 'Budget', departmentId: dep, sectionId: sec2 });
  const s3 = O.addSheet(d, { name: 'Old', departmentId: dep, sectionId: sec }), s4 = O.addSheet(d, { name: 'Gone too', departmentId: dep, sectionId: sec });
  const a1 = O.addSheet(d, { kind: 'app', name: 'ERP' }), a2 = O.addSheet(d, { kind: 'app', name: 'Old app' });
  O.updateSheet(d, s1, { type: 'excel', owner: 'Ann', details: ['a', 'b'], crit: 'high', url: 'https://x.test', note: 'n' });
  O.updateSheet(d, s2, { usedBy: [dep2] });   // Used by: another Department that works in it (ids, never the owner)
  O.addDoc(d, s1, { label: 'Spec', url: 'https://doc.test/1' }); O.addDoc(d, s1, { url: 'https://doc.test/2' });
  O.addLink(d, { fromId: s1, toId: s2, label: 'feeds' }); O.addLink(d, { fromId: s2, toId: a1 }); const lk = O.addLink(d, { fromId: s1, toId: s3, label: 'x' }); O.addLink(d, { fromId: s4, toId: a1 });
  d.links.push({ id: 'l_name', fromName: 'Somebody', toId: s1, label: '', sort: 99999999 });
  const t1 = O.addTicket(d, { title: 'On a sheet', targetId: s1, description: 'desc', priority: 'high', project: 'P', url: 'https://t.test' });
  O.addLog(d, t1, { date: '2026-01-02', hours: 1.5, note: 'worked' });
  O.addTicket(d, { title: 'On a department', targetId: dep2 }); O.addTicket(d, { title: 'On a removed sheet', targetId: s3, blocked: 'waiting' });
  O.addTicket(d, { title: 'Raw', targetRaw: 'Somewhere' }); const t5 = O.addTicket(d, { title: 'Will be removed', type: 'task' });
  const f1 = O.addFlow(d, { title: 'Swimlane', every: 'monthly', teams: ['A', 'B'] });
  const p1 = O.addStep(d, f1, { team: 'A', title: 'First', sheetId: s1, day: 'Mon' }), p2 = O.addStep(d, f1, { team: 'B', title: 'Second', sheetName: 'Loose', note: 'x' }), p3 = O.addStep(d, f1, { team: 'B', title: 'Third', kind: 'end' });
  O.updateStep(d, f1, p2, { triggers: [{ stepId: p1, msg: 'go' }], backs: [{ stepId: p1, msg: 'back' }] }); O.updateStep(d, f1, p3, { triggers: [{ team: 'A', msg: 'hi' }, { stepId: p2, msg: '' }] });
  O.updateFlow(d, f1, { note: 'about', brief: 'what for', draft: '1. a' });
  const n1 = O.addNote(d, f1, { text: 'sticky', x: 5, y: 6, stepId: p1 }); const n2 = O.addNote(d, f1, { text: 'plain', x: 10, y: 20 });
  const f2 = O.addFlow(d, { title: 'Free', teams: [] }); O.switchToFree(d, f2, {}); const b1 = O.addShape(d, f2, { x: 10, y: 10 }), b2 = O.addShape(d, f2, { x: 300, y: 10, shape: 'diamond' }); O.addShape(d, f2, { shape: 'entity', title: 'E' });
  O.updateStep(d, f2, b2, { triggers: [{ stepId: b1, msg: 'yes' }] });
  const f3 = O.addFlow(d, { title: 'Doomed', teams: ['Z'] }); const q = O.addStep(d, f3, { team: 'Z', title: 'q' });
  const fl1 = O.addFlowLink(d, { fromFlowId: f1, toFlowId: f2, label: 'then', fromStepId: p3 }), fl2 = O.addFlowLink(d, { fromFlowId: f1, toFlowId: f3 }); O.addFlowLink(d, { fromFlowId: f3, toFlowId: f2, label: 'x' });
  O.removeLink(d, lk); O.removeSheet(d, s3); O.removeSheet(d, a2); O.removeTicket(d, t5); O.removeStep(d, f1, p2); O.removeNote(d, f1, n2);
  O.removeFlowLink(d, fl1); O.removeFlow(d, f3); O.removeSheet(d, s4);
  return d;
}
