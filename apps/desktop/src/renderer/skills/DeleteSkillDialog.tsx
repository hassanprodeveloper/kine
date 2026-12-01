// Delete skill confirmation (SK4). Not drawn: built from the Remove key dialog pattern and the reference's words (A-23).
import { Dialog } from '../sheets/Dialog';

export const deleteSkillTitle = (name: string): string => `Delete ${name}?`;
export const DELETE_SKILL_TEXT = 'The skill folder moves to the trash. Picks that named it stop using it.';

export function DeleteSkillDialog({ name, busy = false, onCancel, onConfirm }: { name: string; busy?: boolean; onCancel(): void; onConfirm(): void }) {
  return (
    <Dialog title={deleteSkillTitle(name)} onClose={onCancel} width={440}>
      <div className="k-dialog__text">{DELETE_SKILL_TEXT}</div>
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="k-btn k-btn--danger k-btn--sm" disabled={busy} onClick={onConfirm}>
          Delete
        </button>
      </div>
    </Dialog>
  );
}
