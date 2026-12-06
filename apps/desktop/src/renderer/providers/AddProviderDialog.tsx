// Add provider dialog (providers-add-dialog.html, PV7): choose a provider without a key, paste its key, "Test and save".
// The key goes to `provider.testAndSave` and nowhere else; a refusal keeps the dialog open with the provider-named reason (S6-T04).
import { useEffect, useState } from 'react';
import { Button, Dialog, DialogBody, DialogFooter, Heading, Modal, Select, SelectItem, Text, TextField } from '../ui/kit';
import { getKine } from '../kine';
import { testProviderKey } from '../onboarding/ProvidersStep';
import type { ProviderRowData } from './ProviderList';
import styles from './ProviderDialogs.module.css';

export const ADD_PROVIDER_TEXT = 'Choose a provider and paste its key. Kine tests it before saving.';
export const KEY_HELP = 'Only the last 4 characters are ever shown.';
const OFFLINE = "You're offline. Test the key when you're back online.";

export interface AddProviderDialogProps {
  /** The providers without a key (`provider.list` rows in state not_connected). */
  providers: readonly ProviderRowData[];
  /** The provider chosen when it opens (Add key on a row); the first one otherwise. */
  initialId?: string;
  /** A key already typed (static fixture only). */
  initialKey?: string;
  onClose(): void;
  /** The key was tested and saved. */
  onSaved(): void;
  /** Tells the dialog shell whether a key has been typed, so a backdrop click keeps it open. */
  onDirtyChange?(dirty: boolean): void;
}

export function AddProviderDialog(p: AddProviderDialogProps) {
  const [dirty, setDirty] = useState(false);
  return (
    <Modal isOpen isDirty={dirty} onOpenChange={(o) => { if (!o) p.onClose(); }} className={`react-aria-Modal ${styles['add'] ?? ''}`}>
      <Dialog aria-label="Add provider">
        <Heading slot="title">Add provider</Heading>
        <AddProviderForm {...p} onDirtyChange={setDirty} />
      </Dialog>
    </Modal>
  );
}

/** The dialog's content: the provider select, the key field and the two buttons. */
export function AddProviderForm({ providers, initialId, initialKey = '', onClose, onSaved, onDirtyChange }: AddProviderDialogProps) {
  const [id, setId] = useState(initialId ?? providers[0]?.id ?? '');
  const [key, setKey] = useState(initialKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => onDirtyChange?.(key !== initialKey), [key, initialKey, onDirtyChange]);
  const chosen = providers.find((p) => p.id === id) ?? providers[0];
  const name = chosen?.name ?? '';

  const submit = async (): Promise<void> => {
    if (chosen === undefined || key.trim() === '' || busy) return;
    setBusy(true);
    setError('');
    const out = await testProviderKey(getKine(), chosen.id, key, { clearDraft: () => setKey(''), restoreDraft: setKey });
    setBusy(false);
    if (out.kind === 'saved') onSaved();
    else if (out.kind === 'offline') setError(OFFLINE);
    else setError(out.message);
  };
  const pick = (next: string): void => {
    setId(next);
    setError('');
  };

  return (
    <>
      <DialogBody className={styles['body']}>
        <Text>{ADD_PROVIDER_TEXT}</Text>
        <Select className={`react-aria-Select ${styles['select'] ?? ''}`} label="Provider" items={providers} selectedKey={chosen?.id ?? null} onSelectionChange={(k) => pick(String(k))}>
          {(p) => (
            <SelectItem id={p.id} textValue={p.name}>
              <Text slot="label">{p.name}</Text>
              <Text slot="description">{p.modelSummary}</Text>
            </SelectItem>
          )}
        </Select>
        <TextField
          type="password"
          label={`${name} key`}
          autoComplete="off"
          spellCheck="false"
          isDisabled={busy}
          value={key}
          onChange={(v) => {
            setKey(v);
            setError('');
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            } else e.continuePropagation(); // react-aria stops every key it handles; Escape must reach the Modal
          }}
          description={KEY_HELP}
          isInvalid={error !== ''}
          errorMessage={error}
        />
      </DialogBody>
      <DialogFooter>
        <Button variant="quiet" size="sm" onPress={onClose}>
          Cancel
        </Button>
        <Button variant="primary" size="sm" isDisabled={busy || key.trim() === '' || chosen === undefined} onPress={() => void submit()}>
          Test and save
        </Button>
      </DialogFooter>
    </>
  );
}
