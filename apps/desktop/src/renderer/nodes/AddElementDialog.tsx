// Add element dialog (V13-T07, PL-40, A-13): kind chips + name field in the kit dialog shell; Add sends `subject.create {kind, name}` and a
// refusal shows under the name field. The new card appears from the `subject.upserted` event, not from this component.
import { useState } from 'react';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, TextField, ToggleButton, ToggleButtonGroup } from '../ui/kit';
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

const ALERT = 'alertdialog' as const;

export function AddElementBody(p: AddElementBodyProps) {
  const canAdd = !p.busy && p.name.trim() !== '';
  return (
    <>
      <DialogBody style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
        <ToggleButtonGroup
          aria-label="Kind"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[p.kind]}
          onSelectionChange={(keys) => {
            const k = KINDS.find((x) => x.key === [...keys][0]);
            if (k !== undefined) p.onKind(k.key);
          }}
        >
          {KINDS.map((k) => (
            <ToggleButton key={k.key} id={k.key} variant="secondary">
              {k.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <TextField
          label="Name"
          autoFocus
          value={p.name}
          isDisabled={p.busy}
          isInvalid={p.error !== null}
          errorMessage={p.error ?? undefined}
          onChange={p.onName}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing && canAdd) p.onAdd();
          }}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" onPress={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" isDisabled={!canAdd} onPress={p.onAdd}>
          Add
        </Button>
      </DialogFooter>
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
    <Modal isOpen isDirty={name !== ''} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog aria-label="Add element">
        <Heading slot="title">Add element</Heading>
        <AddElementBody kind={kind} name={name} error={error} busy={busy} onKind={setKind} onName={setName} onCancel={onClose} onAdd={add} />
      </Dialog>
    </Modal>
  );
}

export function DeleteElementBody({ name, error, busy, onCancel, onDelete }: { name: string; error: string | null; busy: boolean; onCancel(): void; onDelete(): void }) {
  return (
    <>
      <DialogBody>
        <p>Delete {name}? Scenes that list it will need review.</p>
        {error === null ? null : (
          <span className="k-field__help" role="alert">
            {error}
          </span>
        )}
      </DialogBody>
      <DialogFooter>
        <Button variant="secondary" autoFocus onPress={onCancel}>
          Cancel
        </Button>
        <Button variant="danger" isDisabled={busy} onPress={onDelete}>
          Delete
        </Button>
      </DialogFooter>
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
    <Modal isOpen onOpenChange={(o) => { if (!o) onClose(); }}>
      <Dialog role={ALERT} aria-label="Delete element">
        <Heading slot="title">Delete element</Heading>
        <DeleteElementBody name={name} error={error} busy={busy} onCancel={onClose} onDelete={del} />
      </Dialog>
    </Modal>
  );
}
