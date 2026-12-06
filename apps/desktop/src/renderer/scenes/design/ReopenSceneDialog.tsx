// Reopen scene confirmation (ST-09, A-11): the approve dialog's pattern on the kit Modal + alertdialog.
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Text } from '../../ui/kit';
import styles from './SceneDialogs.module.css';

export const REOPEN_TEXT =
  'Reopening unlocks the scene for edits and marks later stages Needs review. Takes and files are kept. Nothing will rerun by itself.';

const ROLE = 'alertdialog' as const;

export function ReopenSceneDialog({ heading, onCancel, onConfirm }: { heading: string; onCancel(): void; onConfirm(): void }) {
  return (
    <Modal isOpen onOpenChange={(o) => { if (!o) onCancel(); }} className={`react-aria-Modal ${styles['confirm'] ?? ''}`}>
      <Dialog role={ROLE} className="react-aria-Dialog k-dialog">
        <Heading slot="title">{`Reopen ${heading}?`}</Heading>
        <DialogBody>
          <Text>{REOPEN_TEXT}</Text>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" autoFocus onPress={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onPress={onConfirm}>
            <span>Reopen scene</span>
          </Button>
        </DialogFooter>
      </Dialog>
    </Modal>
  );
}
