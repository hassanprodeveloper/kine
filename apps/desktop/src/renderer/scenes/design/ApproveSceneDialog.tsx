// Approve scene confirmation (Dialog.md; canvas-nodes.md "Approve scene"; R3, G1, M8) on the shared Dialog.
// Markup, classes and inline styles from reference/scene-approve-confirm.html. Appears instantly (M8).
import { Dialog } from '../../sheets/Dialog';
import { Icon } from '../../shell/icons';

export interface ApproveSceneDialogProps {
  /** "S05 · Night crossing". */
  heading: string;
  onCancel(): void;
  onConfirm(): void;
}

export function ApproveSceneDialog({ heading, onCancel, onConfirm }: ApproveSceneDialogProps) {
  return (
    <Dialog title={`Approve ${heading}?`} onClose={onCancel} width={460}>
      <p className="k-dialog__text">
        Approving locks the scene text, characters, looks and location. You can&apos;t unapprove or edit the scene afterwards. Approving does not
        start any generation.
      </p>
      <div className="k-node__line" style={{ margin: '-8px 0 20px' }}>
        <Icon name="info" size={13} />
        Next: Generate videos opens the Shots node for this scene.
      </div>
      <div className="k-dialog__actions">
        {/* Cancel is first, so the shared Dialog focuses it on open: the safe action for an irreversible confirm. */}
        <button type="button" className="k-btn k-btn--secondary" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="k-btn k-btn--primary" onClick={onConfirm}>
          <Icon name="check" size={15} />
          Approve scene
        </button>
      </div>
    </Dialog>
  );
}
