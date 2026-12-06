// Approve scene confirmation (Dialog.md; canvas-nodes.md "Approve scene"; R3, G1, M8) on the kit Modal + alertdialog.
// Copy from reference/scene-approve-confirm.html. Appears instantly (M8): the kit Modal has no enter animation.
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Text } from '../../ui/kit';
import { Icon } from '../../shell/icons';
import styles from './SceneDialogs.module.css';

export interface ApproveSceneDialogProps {
  /** "S05 · Night crossing". */
  heading: string;
  onCancel(): void;
  onConfirm(): void;
}

const ROLE = 'alertdialog' as const;

export function ApproveSceneDialog({ heading, onCancel, onConfirm }: ApproveSceneDialogProps) {
  return (
    <Modal isOpen onOpenChange={(o) => { if (!o) onCancel(); }} className={`react-aria-Modal ${styles['confirm'] ?? ''}`}>
      <Dialog role={ROLE} className="react-aria-Dialog k-dialog">
        <Heading slot="title">{`Approve ${heading}?`}</Heading>
        <DialogBody className={styles['body']}>
          <Text>
            Approving locks the scene text, characters, looks and location. You can&apos;t unapprove or edit the scene afterwards. Approving does
            not start any generation.
          </Text>
          <div className="k-node__line">
            <Icon name="info" size={13} />
            Next: Generate videos opens the Shots node for this scene.
          </div>
        </DialogBody>
        <DialogFooter>
          {/* Cancel is first and has focus on open: the safe action for an irreversible confirm. */}
          <Button variant="secondary" autoFocus onPress={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onPress={onConfirm}>
            <Icon name="check" size={15} />
            <span>Approve scene</span>
          </Button>
        </DialogFooter>
      </Dialog>
    </Modal>
  );
}
