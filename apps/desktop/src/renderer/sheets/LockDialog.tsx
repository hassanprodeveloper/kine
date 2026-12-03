// Lock dialog (13 §4, 04 §7): pick the ready sheet take to lock (default: the card's current take) and, for a character
// when BytePlus access is available (Q-2-5, Q-2-27), whether to register the identity for Seedance.
import { useState } from 'react';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Badge, Button } from '../ui';
import { Dialog } from './Dialog';
import { readyTakes, type TakeOption } from './select';

/** 05 §8: shown at registration. */
export const REAL_PERSON_NOTICE = 'The portrait must not resemble a real person.';

/** The registration checkbox is offered for character looks only, and only with valid BytePlus Access Key credentials. */
export const showRegisterToggle = (kind: string, accessAvailable: boolean): boolean => kind === 'character' && accessAvailable;

export interface LockDialogViewProps {
  takes: TakeOption[];
  takeId: string;
  canRegister: boolean;
  register: boolean;
  busy: boolean;
  error: string | null;
  onTake(id: string): void;
  onRegister(on: boolean): void;
  onLock(): void;
  onCancel(): void;
}

export function LockDialogView(p: LockDialogViewProps) {
  return (
    <>
      <div className="k-dialog__text">
        {p.takes.length === 0 ? (
          <div>No ready sheet to lock yet. Generate or upload one first.</div>
        ) : (
          <label className="k-field">
            Take
            <select className="k-sel" aria-label="Take" value={p.takeId} disabled={p.busy} onChange={(e) => p.onTake(e.target.value)}>
              {p.takes.map((t) => (
                <option key={t.id} value={t.id}>{`Take ${t.number}`}</option>
              ))}
            </select>
          </label>
        )}
        {p.canRegister ? (
          <>
            <label className="k-check">
              <input type="checkbox" checked={p.register} disabled={p.busy} onChange={(e) => p.onRegister(e.target.checked)} />
              Register for Seedance
            </label>
            <div className="k-field__help">{REAL_PERSON_NOTICE}</div>
          </>
        ) : null}
        {p.error !== null ? (
          <div role="alert">
            <Badge tone="danger">{p.error}</Badge>
          </div>
        ) : null}
      </div>
      <div className="k-dialog__actions">
        <Button variant="secondary" onClick={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={p.busy || p.takeId === ''} onClick={p.onLock}>
          Lock
        </Button>
      </div>
    </>
  );
}

/** The `look.lock` payload the dialog sends (03 §3, Q-2-27): identity registration is only offered when `canRegister`. */
export function lockPayload(lookId: string, takeId: string, canRegister: boolean, register: boolean) {
  return { action: 'lock' as const, lookId, takeId, ...(canRegister ? { registerIdentity: register } : {}) };
}

/** The picked take while it is still ready, else the card's current take, else the newest ready one. */
export function defaultTake(takes: TakeOption[], picked: string, currentTakeId: string): string {
  return takes.find((t) => t.id === picked)?.id ?? takes.find((t) => t.id === currentTakeId)?.id ?? takes[takes.length - 1]?.id ?? '';
}

export interface LockDialogProps {
  projectId: string;
  lookId: string;
  /** The look's sheet card: its ready takes are read live, so one that becomes ready while the dialog is open appears. */
  cardId: string;
  currentTakeId: string;
  canRegister: boolean;
  onClose(): void;
}

export function LockDialog(p: LockDialogProps) {
  const stream = `project:${p.projectId}` as const;
  const takeRows = useKine((st) => st.entities['takes']);
  const takes = readyTakes(takeRows, p.cardId);
  const [picked, setTakeId] = useState('');
  const takeId = defaultTake(takes, picked, p.currentTakeId);
  const [register, setRegister] = useState(true); // Q-2-27: on by default when offered
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await getKine().command('look.lock', lockPayload(p.lookId, takeId, p.canRegister, register), stream);
      p.onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };
  return (
    <Dialog title="Lock look" onClose={p.onClose}>
      <LockDialogView
        takes={takes}
        takeId={takeId}
        canRegister={p.canRegister}
        register={register}
        busy={busy}
        error={error}
        onTake={setTakeId}
        onRegister={setRegister}
        onLock={() => void lock()}
        onCancel={p.onClose}
      />
    </Dialog>
  );
}
