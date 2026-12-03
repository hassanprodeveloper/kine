// Add provider dialog (providers-add-dialog.html, PV7): choose a provider without a key, paste its key, "Test and save".
// The key goes to `provider.testAndSave` and nowhere else; a refusal keeps the dialog open with the provider-named reason (S6-T04).
import { useEffect, useId, useRef, useState } from 'react';
import { useDismiss } from '../ui/useDismiss';
import { getKine } from '../kine';
import { testProviderKey } from '../onboarding/ProvidersStep';
import { Icon } from '../shell/icons';
import { Dialog } from '../sheets/Dialog';
import type { ProviderRowData } from './ProviderList';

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
    <Dialog title="Add provider" onClose={p.onClose} width={520} belowTitleBar dirty={dirty}>
      <AddProviderForm {...p} onDirtyChange={setDirty} />
    </Dialog>
  );
}

/** The dialog's content: the provider select, the key field and the two buttons. */
export function AddProviderForm({ providers, initialId, initialKey = '', onClose, onSaved, onDirtyChange }: AddProviderDialogProps) {
  const [id, setId] = useState(initialId ?? providers[0]?.id ?? '');
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(initialKey);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const keyId = useId();
  const select = useRef<HTMLDivElement>(null);
  useDismiss(select, open, () => setOpen(false), { escape: false }); // the dialog's Esc closes the whole dialog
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
    setOpen(false);
    setError('');
  };

  return (
    <>
      <div className="k-dialog__text">{ADD_PROVIDER_TEXT}</div>
      <div className="k-field">
        <span className="k-field__label" id={`${keyId}-label`}>
          Provider
        </span>
        <div ref={select} style={{ position: 'relative' }}>
          <div
            className="k-sel"
            role="combobox"
            tabIndex={0}
            aria-labelledby={`${keyId}-label`}
            aria-haspopup="listbox"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
                e.preventDefault();
                setOpen(true);
              }
            }}
          >
            <span className="k-dot" style={{ color: 'var(--text-muted)' }} />
            <div className="k-sel__main">
              {name} <span className="k-sel__sub">{`· ${chosen?.modelSummary ?? ''}`}</span>
            </div>
            <Icon name="chevd" size={16} />
          </div>
          {open ? (
            <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 1 }}>
              <div className="k-menu" role="listbox" style={{ display: 'flex' }}>
                {providers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    role="option"
                    aria-selected={p.id === id}
                    className={p.id === id ? 'k-menu__item k-menu__item--on' : 'k-menu__item'}
                    onClick={() => pick(p.id)}
                  >
                    <span>{p.name}</span>
                    <span className="k-sel__sub">{p.modelSummary}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <div style={{ height: 16 }} />
      <div className={error === '' ? 'k-field' : 'k-field k-field--error'}>
        <label className="k-field__label" htmlFor={keyId}>{`${name} key`}</label>
        <div style={{ display: 'flex', gap: 8 }}>
          <div className="k-input" style={{ flex: 1 }}>
            <input
              id={keyId}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={key}
              disabled={busy}
              style={{ fontFamily: 'var(--font-mono)' }}
              onChange={(e) => {
                setKey(e.target.value);
                setError('');
              }}
            />
          </div>
        </div>
        <div className="k-field__help" role={error === '' ? undefined : 'alert'}>
          {error === '' ? KEY_HELP : error}
        </div>
      </div>
      <div className="k-dialog__actions" style={{ marginTop: 20 }}>
        <button type="button" className="k-btn k-btn--ghost k-btn--sm" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="k-btn k-btn--primary k-btn--sm" disabled={busy || key.trim() === '' || chosen === undefined} onClick={() => void submit()}>
          Test and save
        </button>
      </div>
    </>
  );
}
