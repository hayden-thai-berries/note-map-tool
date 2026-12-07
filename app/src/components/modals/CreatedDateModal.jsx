import { useState } from 'react';
import { useRecords } from '../../lib/records.js';
import * as o from '../../lib/ops.js';
import { Modal, useCommit, field, Label } from './Modal.jsx';

const todayStr = () => { const x = new Date(); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const TYPE = { ticket: 'ticket', project: 'project', change: 'change request', feature: 'feature' };

/* Change a ticket's creation date. The date is part of its ID, so the ID changes too; afterwards the ticket form opens again under the new ID. */
export default function CreatedDateModal({ id, onClose, onDone }) {
  const { data } = useRecords(), t = data.tickets.items.find((x) => x.id === id);
  const [date, setDate] = useState(() => (t && o.createdOn(t)) || todayStr()), c = useCommit(onClose);
  let plan = null, err = null;
  try { plan = o.planCreatedDate(data, id, date); } catch (e) { err = e.message; }
  const unchanged = !plan || plan.to === plan.from;
  const submit = () => { if (unchanged) return; let to; c.act((d) => { to = o.changeCreatedDate(d, id, date); }).then((ok) => ok && onDone(to)); };
  return (
    <Modal title="Change creation date" onClose={onClose} onSubmit={submit} c={c} submitLabel="Change date" disableSubmit={unchanged}>
      <p className="mb-3 text-sm text-slate-700"><b>{t?.title}</b> ({TYPE[t?.type] || 'ticket'}) was created on the wrong day? The date is part of its ID, so the ID changes too.</p>
      <Label t="Created on"><input type="date" aria-label="Created on" className={`${field} !w-auto`} value={date} max={todayStr()} onChange={(e) => setDate(e.target.value)} autoFocus /><div className="mt-0.5 text-[11px] text-slate-400">Today or earlier</div></Label>
      {err ? <p role="alert" className="mb-2 rounded-lg border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-800">{err}</p> : !unchanged && (
        <div aria-live="polite" className="mb-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          <p>ID will become <b className="font-mono">{plan.to}</b> (now {plan.from})</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {plan.kids > 0 && <li>{plan.kids} {plan.kids === 1 ? 'item' : 'items'} in this project will point to the new ID</li>}
            {plan.steps > 0 && <li>{plan.steps} workflow {plan.steps === 1 ? 'step' : 'steps'} will point to the new ID</li>}
            <li>Searching the old ID still finds it</li>
            <li>Time logs keep their own dates</li>
          </ul>
        </div>
      )}
    </Modal>
  );
}
