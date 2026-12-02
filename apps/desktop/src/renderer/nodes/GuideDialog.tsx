// The film guide dialog (S18-T06, DL-97 (4), A-103): the markdown as preformatted text in a scroll box; Edit swaps it for a
// textarea, Save sends `film.updateGuide` and a refusal shows under the field. Everything is disabled while Claude writes.
import { useState } from 'react';
import { Button, TextArea } from '../ui';
import { Dialog } from '../sheets/Dialog';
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
}

/** The dialog content as a pure view (testable without the portal). */
export function GuideDialogBody(p: GuideDialogBodyProps) {
  return (
    <>
      {p.editing ? (
        <div className={p.error === null ? 'k-field' : 'k-field k-field--error'}>
          <label className="k-field__label" htmlFor="film-guide-text">
            Film guide
          </label>
          <TextArea id="film-guide-text" rows={16} value={p.draft} disabled={p.writing || p.saving} onChange={(e) => p.onDraft(e.target.value)} />
          {p.error === null ? null : (
            <span className="k-field__help" role="alert">
              {p.error}
            </span>
          )}
        </div>
      ) : (
        <pre className={`k-dialog__text ${styles.text}`} data-testid="guide-text">
          {p.markdown}
        </pre>
      )}
      <div className="k-dialog__actions">
        {p.editing ? (
          <>
            <button type="button" className="k-btn k-btn--ghost" onClick={p.onCancel}>
              Cancel
            </button>
            <Button variant="primary" disabled={p.writing || p.saving} onClick={p.onSave}>
              Save
            </Button>
          </>
        ) : (
          <>
            <button type="button" className="k-btn k-btn--ghost" onClick={p.onClose}>
              Close
            </button>
            <Button variant="secondary" disabled={p.writing} onClick={p.onEdit}>
              Edit
            </Button>
          </>
        )}
      </div>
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

export function GuideDialog({ markdown, writing, onSave, onClose }: GuideDialogProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(markdown);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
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
    <Dialog title="Film guide" onClose={onClose} width={640}>
      <GuideDialogBody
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
  );
}
