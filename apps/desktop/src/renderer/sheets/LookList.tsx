// Looks of one subject (13 §4): per look its sheet card, lock state, identity status and the actions
// Upload, Generate, Lock / Unlock and Register identity. `LookRow {lookId}` reads its own fields with one shallow
// selector, so one `look.upserted` re-renders exactly that row (Q-1-106).
// Design (canvas-nodes.md "Sheets", reference/canvas-full-pipeline.html, canvas-node-spec.html): one `k-well` image for the
// selected look, the looks as `k-mini` chips (switching a chip switches the image), a dashed `k-mini--add` chip, then the
// `k-node__line` notes. Rows of the other looks stay mounted, hidden, so each keeps its own selector and dialogs.
import { Fragment, memo, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { GenerationCard } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { kineStore, useKine } from '../store';
import { Badge, Input } from '../ui';
import { IdentityBadge } from './IdentityBadge';
import { LockDialog, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { SheetGenerateDialog } from './SheetGenerateDialog';
import { lookIdsKey, readyTakes, registrationAvailable, selectLookView, sheetCardState, type TakeOption } from './select';
import styles from './LookList.module.css';

/** The image note under the well, per sheet type (reference/canvas-full-pipeline.html). */
const NOTE: Record<string, string> = {
  character: 'One image: front, back, face',
  location: 'One wide establishing image',
  prop: 'One image: front, side, back, detail',
};

/** The dashed add chip: "+ Look" on characters, "+ Variant" on locations and props (canvas-nodes.md "Sheets"). */
export const addChipLabel = (kind: string): string => (kind === 'character' ? '+ Look' : '+ Variant');

/** Enter and Space press a `role="button"` chip, as a native button does. */
function pressKey(e: KeyboardEvent<HTMLElement>, press: () => void): void {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  press();
}

export interface LookRowProps {
  projectId: string;
  lookId: string;
  kind: string;
  /** The look the node shows; the other rows render hidden. */
  selected?: boolean;
  /** The chip row, drawn between the actions and the notes of the selected row. */
  chips?: ReactNode;
}

/** The `look.lock` payload the Unlock button sends (03 §3). */
export const unlockPayload = (lookId: string) => ({ action: 'unlock' as const, lookId });

export const LookRow = memo(function LookRow({ projectId, lookId, kind, selected = true, chips }: LookRowProps) {
  const v = useKine(useShallow((s) => selectLookView(s, lookId)));
  const cardState = useKine((s) => sheetCardState(s, lookId));
  const access = useKine(registrationAvailable);
  const [dialog, setDialog] = useState<'generate' | 'lock' | null>(null);
  const [lockTakes, setLockTakes] = useState<TakeOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stream = `project:${projectId}` as const;
  const locked = v.lockedAt !== null;
  const canRegister = showRegisterToggle(kind, access);
  const canRegisterNow = kind === 'character' && locked && v.identityStatus !== 'active' && v.identityStatus !== 'processing' && v.identityStatus !== 'pending';
  // No sheet yet (canvas-node-spec.html): an empty well; the card has nothing to show or do until its first take.
  const noSheet = v.cardId === '' || cardState === '';

  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const upload = (): void => run(() => getKine().command('sheet.upload', { lookId }, stream));
  const unlock = (): void => run(() => getKine().command('look.lock', unlockPayload(lookId), stream));
  const register = (): void => run(() => getKine().command('look.registerIdentity', { lookId }, stream));
  const openLock = (): void => {
    setLockTakes(readyTakes(kineStore.getState().entities['takes'], v.cardId));
    setDialog('lock');
  };

  return (
    <div className={selected ? styles['row'] : undefined} hidden={!selected} data-testid="look-row" data-look-id={lookId} data-locked={locked ? 'true' : 'false'}>
      {noSheet ? (
        <>
          <div className="k-well k-well--empty" style={{ height: 124 }}>
            No sheet yet
          </div>
          {v.cardId !== '' ? (
            <div hidden>
              <GenerationCard cardId={v.cardId} />
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div className="k-well">
            <GenerationCard cardId={v.cardId} />
          </div>
          {NOTE[kind] !== undefined ? (
            <div className="k-node__line">
              <Icon name="image" size={12} />
              {NOTE[kind]}
            </div>
          ) : null}
        </>
      )}
      <div className="nodrag" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy || locked} onClick={upload}>
          <Icon name="upload" size={15} />
          Upload
        </button>
        <button className="k-btn k-btn--outline k-btn--sm" type="button" disabled={busy || locked} onClick={() => setDialog('generate')}>
          <Icon name="sparkle" size={15} />
          Generate with AI
        </button>
        {locked ? (
          <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={unlock}>
            Unlock
          </button>
        ) : (
          <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy || v.cardId === ''} onClick={openLock}>
            <Icon name="lock" size={15} />
            Lock
          </button>
        )}
        {canRegisterNow ? (
          <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={register}>
            Register identity
          </button>
        ) : null}
      </div>
      {chips}
      {noSheet ? <div className="k-node__line">One image per variant.</div> : null}
      <IdentityBadge status={v.identityStatus} error={v.identityError} />
      {canRegisterNow ? <div className="k-node__line">{REAL_PERSON_NOTICE}</div> : null}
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

/** One look as a `k-mini` chip; `k-mini--on` marks the look the node shows. */
export const LookChip = memo(function LookChip({ lookId, selected, onSelect }: { lookId: string; selected: boolean; onSelect(lookId: string): void }) {
  const name = useKine((s) => selectLookView(s, lookId).name);
  return (
    <span
      className={selected ? 'k-mini k-mini--on' : 'k-mini'}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      data-testid="look-chip"
      onClick={() => onSelect(lookId)}
      onKeyDown={(e) => pressKey(e, () => onSelect(lookId))}
    >
      {name}
    </span>
  );
});

export interface LookListViewProps {
  lookIds: string[];
  /** The look the node shows; '' falls back to the first. */
  selected?: string;
  /** Subject kind: picks the add chip's label. */
  kind?: string;
  adding: string;
  busy: boolean;
  error: string | null;
  onAdding(name: string): void;
  onAdd(): void;
  /** One look row; `chips` goes to the selected row only. */
  renderRow(lookId: string, selected: boolean, chips: ReactNode): ReactNode;
  renderChip?(lookId: string, selected: boolean): ReactNode;
}

export function LookListView(p: LookListViewProps) {
  const shown = p.selected !== undefined && p.lookIds.includes(p.selected) ? p.selected : (p.lookIds[0] ?? '');
  const canAdd = !p.busy && p.adding.trim() !== '';
  const add = (): void => {
    if (canAdd) p.onAdd();
  };
  const addLabel = addChipLabel(p.kind ?? 'character');
  const chips = (
    <>
      <div className="nodrag" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {p.lookIds.map((id) => (
          <Fragment key={id}>{p.renderChip?.(id, id === shown)}</Fragment>
        ))}
        <span
          className="k-mini k-mini--add"
          role="button"
          tabIndex={canAdd ? 0 : -1}
          aria-disabled={!canAdd}
          aria-label={addLabel === '+ Look' ? 'Add look' : undefined}
          onClick={add}
          onKeyDown={(e) => pressKey(e, add)}
        >
          {addLabel}
        </span>
      </div>
      <div className="nodrag nowheel">
        <Input aria-label="New look name" placeholder="New look name" value={p.adding} disabled={p.busy} onChange={(e) => p.onAdding(e.target.value)} />
      </div>
    </>
  );
  return (
    <div className={styles['list']} data-testid="look-list">
      {p.lookIds.map((id) => (
        <Fragment key={id}>{p.renderRow(id, id === shown, id === shown ? chips : null)}</Fragment>
      ))}
      {p.lookIds.length === 0 ? chips : null}
      {p.error !== null ? (
        <div role="alert">
          <Badge tone="danger">{p.error}</Badge>
        </div>
      ) : null}
    </div>
  );
}

export interface LookListProps {
  projectId: string;
  subjectId: string;
  kind: string;
  /** The look the node shows (chip selection, held by the node for its header badge). */
  selected?: string;
  onSelect?(lookId: string): void;
}

export function LookList({ projectId, subjectId, kind, selected, onSelect }: LookListProps) {
  const key = useKine((s) => lookIdsKey(s, subjectId));
  const lookIds = useMemo(() => (key === '' ? [] : key.split(',')), [key]);
  const [adding, setAdding] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [own, setOwn] = useState('');
  const pick = onSelect ?? setOwn;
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
      selected={selected ?? own}
      kind={kind}
      adding={adding}
      busy={busy}
      error={error}
      onAdding={setAdding}
      onAdd={add}
      renderRow={(id, isShown, chips) => <LookRow projectId={projectId} lookId={id} kind={kind} selected={isShown} chips={chips} />}
      renderChip={(id, isShown) => <LookChip lookId={id} selected={isShown} onSelect={pick} />}
    />
  );
}
