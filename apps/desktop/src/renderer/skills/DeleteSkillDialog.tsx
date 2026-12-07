// Delete skill confirmation (SK4). Not drawn: built from the Remove key dialog pattern and the reference's words (A-23).
// Kit Modal + alertdialog Dialog (A-U1-T02-2).
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal } from '../ui/kit';
import styles from './Skills.module.css';

export const deleteSkillTitle = (name: string): string => `Delete ${name}?`;
export const DELETE_SKILL_TEXT = 'The skill folder moves to the trash. Picks that named it stop using it.';

const ALERT = 'alertdialog' as const;

export function DeleteSkillDialog({ name, busy = false, onCancel, onConfirm }: { name: string; busy?: boolean; onCancel(): void; onConfirm(): void }) {
  return (
    <Modal isOpen isDismissable onOpenChange={(open) => { if (!open) onCancel(); }} className={`react-aria-Modal ${styles.dialog}`}>
      <Dialog role={ALERT}>
        <Heading slot="title">{deleteSkillTitle(name)}</Heading>
        <DialogBody>
          <p>{DELETE_SKILL_TEXT}</p>
        </DialogBody>
        <DialogFooter>
          <Button variant="quiet" size="sm" onPress={onCancel}>
            Cancel
          </Button>
          <Button variant="danger" size="sm" isDisabled={busy} onPress={onConfirm}>
            Delete
          </Button>
        </DialogFooter>
      </Dialog>
    </Modal>
  );
}
