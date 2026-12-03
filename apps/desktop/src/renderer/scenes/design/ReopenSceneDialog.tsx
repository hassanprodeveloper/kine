// Reopen scene confirmation (ST-09, A-11): the approve dialog's pattern on the shared Dialog.
import { Dialog } from '../../sheets/Dialog';

export const REOPEN_TEXT =
  'Reopening unlocks the scene for edits and marks later stages Needs review. Takes and files are kept. Nothing will rerun by itself.';

export function ReopenSceneDialog({ heading, onCancel, onConfirm }: { heading: string; onCancel(): void; onConfirm(): void }) {
  return (
    <Dialog title={`Reopen ${heading}?`} onClose={onCancel} width={460}>
      <p className="k-dialog__text">{REOPEN_TEXT}</p>
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="k-btn k-btn--primary" onClick={onConfirm}>
          Reopen scene
        </button>
      </div>
    </Dialog>
  );
}
