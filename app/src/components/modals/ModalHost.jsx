import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import DepartmentModal from './DepartmentModal.jsx';
import FunctionModal from './FunctionModal.jsx';
import FileModal from './FileModal.jsx';
import LinkModal from './LinkModal.jsx';
import TicketForm from '../TicketForm.jsx';
import CheckMapModal from './CheckMapModal.jsx';
import CreatedDateModal from './CreatedDateModal.jsx';
import AiPanel from '../AiPanel.jsx';
import SnapshotsModal from '../SnapshotsModal.jsx';

const Ctx = createContext({ open: () => {}, close: () => {} });
export const useModals = () => useContext(Ctx);

/* One modal at a time. open('department' | 'function' | 'file' | 'link' | 'ticket' | 'check' | 'snapshots' | 'ai', params); opening another replaces the current one. */
export function ModalProvider({ children }) {
  const [m, setM] = useState(null), close = useCallback(() => setM(null), []), open = useCallback((kind, params = {}) => setM({ kind, params, n: Date.now() }), []);
  const api = useMemo(() => ({ open, close }), [open, close]), p = m?.params || {};
  return (
    <Ctx.Provider value={api}>
      {children}
      {m?.kind === 'department' && <DepartmentModal key={m.n} {...p} onClose={close} open={open} />}
      {m?.kind === 'function' && <FunctionModal key={m.n} {...p} onClose={close} />}
      {m?.kind === 'file' && <FileModal key={m.n} {...p} onClose={close} open={open} />}
      {m?.kind === 'link' && <LinkModal key={m.n} {...p} onClose={close} />}
      {m?.kind === 'check' && <CheckMapModal key={m.n} onClose={close} />}
      {m?.kind === 'snapshots' && <SnapshotsModal key={m.n} onClose={close} />}
      {m?.kind === 'ai' && <AiPanel key={m.n} onClose={close} />}
      {m?.kind === 'ticket' && <TicketForm key={m.n} id={p.id} preset={p.preset} onOpen={(id, preset) => open('ticket', { id, preset })} onChangeDate={(id) => open('created', { id })} onClose={close} />}
      {m?.kind === 'created' && <CreatedDateModal key={m.n} id={p.id} onClose={() => open('ticket', { id: p.id })} onDone={(id) => open('ticket', { id })} />}
    </Ctx.Provider>
  );
}
