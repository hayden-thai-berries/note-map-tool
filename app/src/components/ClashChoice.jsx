import { quiet } from './modals/Modal.jsx';

/* The Data file changed on disk while a create or a restore was being written: the same Reload / Overwrite choice as a save (ADR 0002). */
export default function ClashChoice({ onChoose }) {
  return (
    <div role="alert" className="mb-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-sm">
      <b>The Data file changed on disk</b> since this page opened it (another tab, or an edit outside the app). Nothing was overwritten.
      <div className="mt-1 flex gap-2"><button type="button" className={quiet} onClick={() => onChoose('reload')}>Reload (discard my edits)</button><button type="button" className={quiet} onClick={() => onChoose('overwrite')}>Overwrite (keep my edits)</button></div>
    </div>
  );
}
