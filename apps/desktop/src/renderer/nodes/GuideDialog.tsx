// The film guide dialog (S18-T06, DL-97 (4), A-103): the markdown as preformatted text in a scroll box; Edit swaps it for a
// textarea, Save sends `film.updateGuide` and a refusal shows under the field. Everything is disabled while Claude writes.
import { useState } from 'react';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, TextArea } from '../ui/kit';
import { useBrainWarm, WarmNote } from './BrainDialog';
import styles from './GuideDialog.module.css';

export interface GuideDialogBodyProps {
  markdown: string;
  writing: boolean;
  editing: boolean;
  draft: string;
  error: string | null;
  saving: boolean;
  onDraft(v: string): void;
  onEdit(): void;
  onCancel(): void;
  onSave(): void;
  onClose(): void;
  /** The film's brain session is warm: one static note (FB2-T05, 18 §4.4). */
  warm?: boolean;
}

/** The dialog content as a pure view (testable without the portal): a scrolling body and a fixed footer (DUX5). */
export function GuideDialogBody(p: GuideDialogBodyProps) {
  return (
    <>
      <DialogBody>
        {p.editing ? (
          <>
            <TextArea
              autoFocus
              className={styles.field}
              label="Film guide"
              value={p.draft}
              isDisabled={p.writing || p.saving}
              isInvalid={p.error !== null}
              onChange={p.onDraft}
            />
            {p.error === null ? null : (
              <span className={styles.error} role="alert">
                {p.error}
              </span>
            )}
          </>
        ) : (
          <pre className={styles.text} data-testid="guide-text">
            {p.markdown}
          </pre>
        )}
        {p.warm === true ? <WarmNote>Saving this starts a new brain session at the next step.</WarmNote> : null}
      </DialogBody>
      <DialogFooter>
        {p.editing ? (
          <>
            <Button variant="secondary" onPress={p.onCancel}>
              Cancel
            </Button>
            <Button variant="primary" isDisabled={p.writing || p.saving} onPress={p.onSave}>
              Save
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" autoFocus onPress={p.onClose}>
              Close
            </Button>
            <Button variant="secondary" isDisabled={p.writing} onPress={p.onEdit}>
              Edit
            </Button>
          </>
        )}
      </DialogFooter>
    </>
  );
}

export interface GuideDialogProps {
  markdown: string;
  writing: boolean;
  /** Stores the edit; rejects with the refusal. */
  onSave(markdown: string): Promise<void>;
  onClose(): void;
}

/** DUX2 (A-U6-4): editing with a draft that differs from the stored guide. */
export const guideDirty = (editing: boolean, draft: string, markdown: string): boolean => editing && draft !== markdown;

export function GuideDialog({ markdown, writing, onSave, onClose }: GuideDialogProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(markdown);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const warm = useBrainWarm();
  const save = (): void => {
    setSaving(true);
    setError(null);
    onSave(draft).then(
      () => {
        setSaving(false);
        setEditing(false);
      },
      (err: unknown) => {
        setSaving(false);
        setError(err instanceof Error && err.message !== '' ? err.message : 'The guide could not be saved');
      },
    );
  };
  return (
    <Modal isOpen isDirty={guideDirty(editing, draft, markdown)} className={`react-aria-Modal ${styles.modal}`} onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog>
        <Heading slot="title">Film guide</Heading>
        <GuideDialogBody
        warm={warm}
        markdown={markdown}
        writing={writing}
        editing={editing}
        draft={draft}
        error={error}
        saving={saving}
        onDraft={setDraft}
        onEdit={() => {
          setDraft(markdown);
          setError(null);
          setEditing(true);
        }}
        onCancel={() => setEditing(false)}
        onSave={save}
        onClose={onClose}
        />
      </Dialog>
    </Modal>
  );
}
