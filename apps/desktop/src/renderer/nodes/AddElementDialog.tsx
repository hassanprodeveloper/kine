// Add element dialog (V13-T07, PL-40, A-13): kind chips + name field in the `k-dialog` shell; Add sends `subject.create {kind, name}` and a
// refusal shows under the name field. The new card appears from the `subject.upserted` event, not from this component.
import { useState } from 'react';
import { Button, Input } from '../ui';
import { Dialog } from '../sheets/Dialog';
import { getKine } from '../kine';

export type ElementKind = 'character' | 'location' | 'prop';
export const KINDS: readonly { key: ElementKind; label: string }[] = [
  { key: 'character', label: 'Character' },
  { key: 'location', label: 'Location' },
  { key: 'prop', label: 'Prop' },
];

type Send = (type: 'subject.create' | 'subject.delete', payload: never) => Promise<unknown>;

const message = (err: unknown, fallback: string): string => (err instanceof Error && err.message !== '' ? err.message : fallback);

/** Sends `subject.create`; resolves to the refusal message or null. */
export async function submitAddElement(kind: ElementKind, name: string, send: Send = (t, p) => getKine().command(t as 'subject.create', p as never)): Promise<string | null> {
  const trimmed = name.trim();
  if (trimmed === '') return 'Give the element a name';
  try {
    await send('subject.create', { kind, name: trimmed } as never);
    return null;
  } catch (err) {
    return message(err, 'The element could not be added');
  }
}

/** Sends `subject.delete`; resolves to the refusal message (e.g. "Used by 2 shots") or null. */
export async function submitDeleteElement(subjectId: string, send: Send = (t, p) => getKine().command(t as 'subject.delete', p as never)): Promise<string | null> {
  try {
    await send('subject.delete', { subjectId } as never);
    return null;
  } catch (err) {
    return message(err, 'The element could not be deleted');
  }
}

export interface AddElementBodyProps {
  kind: ElementKind;
  name: string;
  error: string | null;
  busy: boolean;
  onKind(k: ElementKind): void;
  onName(v: string): void;
  onCancel(): void;
  onAdd(): void;
}

export function AddElementBody(p: AddElementBodyProps) {
  return (
    <>
      <div className="k-field">
        <span className="k-field__label">Kind</span>
        <div style={{ display: 'flex', gap: 8 }}>
          {KINDS.map((k) => (
            <button key={k.key} type="button" className={p.kind === k.key ? 'k-chip k-chip--selected' : 'k-chip'} aria-pressed={p.kind === k.key} onClick={() => p.onKind(k.key)}>
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <div className={p.error === null ? 'k-field' : 'k-field k-field--error'}>
        <label className="k-field__label" htmlFor="add-element-name">
          Name
        </label>
        <Input id="add-element-name" value={p.name} disabled={p.busy} onChange={(e) => p.onName(e.target.value)} />
        {p.error === null ? null : (
          <span className="k-field__help" role="alert">
            {p.error}
          </span>
        )}
      </div>
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={p.onCancel}>
          Cancel
        </button>
        <Button variant="primary" disabled={p.busy || p.name.trim() === ''} onClick={p.onAdd}>
          Add
        </Button>
      </div>
    </>
  );
}

export function AddElementDialog({ onClose }: { onClose(): void }) {
  const [kind, setKind] = useState<ElementKind>('character');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const add = (): void => {
    setBusy(true);
    setError(null);
    void submitAddElement(kind, name).then((err) => {
      setBusy(false);
      if (err === null) onClose();
      else setError(err);
    });
  };
  return (
    <Dialog title="Add element" onClose={onClose} dirty={name !== ''}>
      <AddElementBody kind={kind} name={name} error={error} busy={busy} onKind={setKind} onName={setName} onCancel={onClose} onAdd={add} />
    </Dialog>
  );
}

export function DeleteElementBody({ name, error, busy, onCancel, onDelete }: { name: string; error: string | null; busy: boolean; onCancel(): void; onDelete(): void }) {
  return (
    <>
      <p className="k-dialog__text">Delete {name}? Scenes that list it will need review.</p>
      {error === null ? null : (
        <span className="k-field__help" role="alert">
          {error}
        </span>
      )}
      <div className="k-dialog__actions">
        <button type="button" className="k-btn k-btn--ghost" onClick={onCancel}>
          Cancel
        </button>
        <Button variant="primary" disabled={busy} onClick={onDelete}>
          Delete
        </Button>
      </div>
    </>
  );
}

export function DeleteElementDialog({ subjectId, name, onClose }: { subjectId: string; name: string; onClose(): void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const del = (): void => {
    setBusy(true);
    setError(null);
    void submitDeleteElement(subjectId).then((err) => {
      setBusy(false);
      if (err === null) onClose();
      else setError(err);
    });
  };
  return (
    <Dialog title="Delete element" onClose={onClose}>
      <DeleteElementBody name={name} error={error} busy={busy} onCancel={onClose} onDelete={del} />
    </Dialog>
  );
}
