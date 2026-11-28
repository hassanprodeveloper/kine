// Looks of one subject (13 §4): per look its sheet card, lock state, identity status and the actions
// Upload, Generate, Lock / Unlock and Register identity. `LookRow {lookId}` reads its own fields with one shallow
// selector, so one `look.upserted` re-renders exactly that row (Q-1-106).
import { memo, useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Lock, LockOpen, Plus, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import { GenerationCard } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { kineStore, useKine } from '../store';
import { Badge, Button, ICON, Input } from '../ui';
import { IdentityBadge } from './IdentityBadge';
import { LockDialog, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { SheetGenerateDialog } from './SheetGenerateDialog';
import { lookIdsKey, readyTakes, registrationAvailable, selectLookView, type TakeOption } from './select';
import styles from './LookList.module.css';

export interface LookRowProps {
  projectId: string;
  lookId: string;
  kind: string;
}

export const LookRow = memo(function LookRow({ projectId, lookId, kind }: LookRowProps) {
  const v = useKine(useShallow((s) => selectLookView(s, lookId)));
  const access = useKine(registrationAvailable);
  const [dialog, setDialog] = useState<'generate' | 'lock' | null>(null);
  const [lockTakes, setLockTakes] = useState<TakeOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stream = `project:${projectId}` as const;
  const locked = v.lockedAt !== null;
  const canRegister = showRegisterToggle(kind, access);
  const canRegisterNow = kind === 'character' && locked && v.identityStatus !== 'active' && v.identityStatus !== 'processing' && v.identityStatus !== 'pending';

  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const upload = (): void => run(() => getKine().command('sheet.upload', { lookId }, stream));
  const unlock = (): void => run(() => getKine().command('look.lock', { action: 'unlock', lookId }, stream));
  const register = (): void => run(() => getKine().command('look.registerIdentity', { lookId }, stream));
  const openLock = (): void => {
    setLockTakes(readyTakes(kineStore.getState().entities['takes'], v.cardId));
    setDialog('lock');
  };

  return (
    <div className={styles['row']} data-testid="look-row" data-look-id={lookId} data-locked={locked ? 'true' : 'false'}>
      <div className={styles['head']}>
        <span className={styles['name']}>{v.name}</span>
        {locked ? (
          <Badge tone="success">
            <Lock {...ICON} /> Locked
          </Badge>
        ) : null}
        <IdentityBadge status={v.identityStatus} error={v.identityError} />
      </div>
      {v.cardId !== '' ? <GenerationCard cardId={v.cardId} /> : null}
      <div className={`${styles['actions']} nodrag`}>
        <Button disabled={busy || locked} onClick={upload}>
          <Upload {...ICON} /> Upload
        </Button>
        <Button disabled={busy || locked} onClick={() => setDialog('generate')}>
          <Sparkles {...ICON} /> Generate
        </Button>
        {locked ? (
          <Button disabled={busy} onClick={unlock}>
            <LockOpen {...ICON} /> Unlock
          </Button>
        ) : (
          <Button disabled={busy || v.cardId === ''} onClick={openLock}>
            <Lock {...ICON} /> Lock
          </Button>
        )}
        {canRegisterNow ? (
          <Button disabled={busy} onClick={register}>
            <ShieldCheck {...ICON} /> Register identity
          </Button>
        ) : null}
      </div>
      {canRegisterNow ? <div className={styles['notice']}>{REAL_PERSON_NOTICE}</div> : null}
      {error !== null ? (
        <div role="alert">
          <Badge tone="danger">{error}</Badge>
        </div>
      ) : null}
      {dialog === 'generate' ? <SheetGenerateDialog projectId={projectId} lookId={lookId} onClose={() => setDialog(null)} /> : null}
      {dialog === 'lock' ? (
        <LockDialog projectId={projectId} lookId={lookId} takes={lockTakes} currentTakeId={v.currentTakeId} canRegister={canRegister} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  );
});

export interface LookListViewProps {
  lookIds: string[];
  adding: string;
  busy: boolean;
  error: string | null;
  onAdding(name: string): void;
  onAdd(): void;
  renderRow(lookId: string): ReactNode;
}

export function LookListView(p: LookListViewProps) {
  return (
    <div className={styles['list']} data-testid="look-list">
      {p.lookIds.map((id) => (
        <div key={id}>{p.renderRow(id)}</div>
      ))}
      <div className={`${styles['add']} nodrag nowheel`}>
        <Input aria-label="New look name" placeholder="New look name" value={p.adding} disabled={p.busy} onChange={(e) => p.onAdding(e.target.value)} />
        <Button disabled={p.busy || p.adding.trim() === ''} onClick={p.onAdd}>
          <Plus {...ICON} /> Add look
        </Button>
      </div>
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
    </div>
  );
}

export function LookList({ projectId, subjectId, kind }: { projectId: string; subjectId: string; kind: string }) {
  const key = useKine((s) => lookIdsKey(s, subjectId));
  const lookIds = useMemo(() => (key === '' ? [] : key.split(',')), [key]);
  const [adding, setAdding] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const add = (): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command('look.create', { subjectId, name: adding.trim() }, `project:${projectId}`)
      .then(() => setAdding(''))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  return (
    <LookListView
      lookIds={lookIds}
      adding={adding}
      busy={busy}
      error={error}
      onAdding={setAdding}
      onAdd={add}
      renderRow={(id) => <LookRow projectId={projectId} lookId={id} kind={kind} />}
    />
  );
}
