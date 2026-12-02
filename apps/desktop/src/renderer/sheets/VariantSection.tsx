// One variant of a subject on the Sheets tab (DL-84 (2), (4)): heading = the look's name; the sheet preview (empty, generating,
// failed with Retry, or the image, which opens the viewer); then Upload, Generate with AI, Lock / Unlock, Register identity
// (characters, when locked) and Remove (DL-80 confirm). Reads its own fields with one shallow selector, so one `look.upserted`
// re-renders exactly that section (Q-1-106). Upload and Generate with AI open their dialogs for this `lookId`.
import { memo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { imageUrl, selectCardView, sendCardCommand } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { kineStore, useKine } from '../store';
import { Badge, Button } from '../ui';
import { Dialog } from './Dialog';
import { GenerateSheetPanel } from './GenerateSheetPanel';
import { IdentityBadge } from './IdentityBadge';
import { LockDialog, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { SheetViewer } from './SheetViewer';
import { UploadSheetPanel } from './UploadSheetPanel';
import { readyTakes, registrationAvailable, selectLookView, sheetCardId, type TakeOption } from './select';
import css from './VariantSection.module.css';

/** The `look.lock` payload the Unlock button sends (03 §3). */
export const unlockPayload = (lookId: string) => ({ action: 'unlock' as const, lookId });

/** "+ Add variant": "Variant <n>", n = one more than the highest number used by a "Variant <n>" name (DL-84 (3)). */
export function nextVariantName(names: readonly string[]): string {
  let top = 0;
  for (const n of names) {
    const m = /^Variant (\d+)$/.exec(n);
    if (m !== null) top = Math.max(top, Number(m[1]));
  }
  return `Variant ${top + 1}`;
}

export type PreviewKind = 'empty' | 'generating' | 'failed' | 'image';

/** What the preview box shows for a sheet card state. Other states (waiting, paused, cancelled…) show the image when there is one, else empty. */
export function previewKind(state: string, assetId: string): PreviewKind {
  if (state === 'submitting' || state === 'generating' || state === 'downloading') return 'generating';
  if (state === 'failed') return 'failed';
  return assetId !== '' ? 'image' : 'empty';
}

export interface PreviewProps {
  kind: PreviewKind;
  src: string;
  name: string;
  errorMessage?: string;
  busy?: boolean;
  onOpen(): void;
  onRetry(): void;
}

/** The preview box (DL-84 (4)): no badge or take count on it. */
export function SheetPreview(p: PreviewProps) {
  if (p.kind === 'image') {
    return (
      <button type="button" className={css['preview']} aria-label={`Open ${p.name}`} data-testid="sheet-preview" onClick={p.onOpen}>
        <img className={css['image']} src={p.src} alt={p.name} />
      </button>
    );
  }
  if (p.kind === 'generating') {
    return (
      <div className={css['preview']} data-testid="sheet-preview">
        <div className={css['stack']}>
          <span>Generating</span>
          <div className="k-progress k-progress--indeterminate" role="progressbar" aria-label="Generating">
            <div className="k-progress__fill" />
          </div>
        </div>
      </div>
    );
  }
  if (p.kind === 'failed') {
    return (
      <div className={css['preview']} data-testid="sheet-preview">
        <div className={css['stack']}>
          <span>{p.errorMessage !== undefined && p.errorMessage !== '' ? p.errorMessage : 'Generation failed'}</span>
          <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={p.busy} onClick={p.onRetry}>
            <Icon name="refresh" size={15} />
            Retry
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className={`${css['preview']} k-well--empty`} data-testid="sheet-preview">
      No sheet yet
    </div>
  );
}

export interface VariantSectionProps {
  projectId: string;
  subjectId: string;
  lookId: string;
  kind: string;
  subjectName: string;
  /** Names of the subject's locked variants (the Generate dialog lists them). */
  lockedNames: string[];
  /** Called after the variant was removed. */
  onRemoved?(): void;
}

export interface RemoveLookDialogProps {
  name: string;
  busy: boolean;
  onCancel(): void;
  onRemove(): void;
}

/** `k-dialog` confirm (reference/scene-approve-confirm.html pattern, A-85). */
export function RemoveLookDialogView(p: RemoveLookDialogProps) {
  return (
    <>
      <p className="k-dialog__text">{`Remove ${p.name}? Its sheet images stay in the project folder.`}</p>
      <div className="k-dialog__actions">
        <Button variant="secondary" onClick={p.onCancel}>
          Cancel
        </Button>
        <Button variant="primary" disabled={p.busy} onClick={p.onRemove}>
          Remove
        </Button>
      </div>
    </>
  );
}

export const VariantSection = memo(function VariantSection({ projectId, subjectId, lookId, kind, subjectName, lockedNames, onRemoved }: VariantSectionProps) {
  const v = useKine(useShallow((s) => selectLookView(s, lookId)));
  const card = useKine(useShallow((s) => {
    const c = selectCardView(s, sheetCardId(s, lookId));
    return { state: c.state, assetId: c.assetId, attemptId: c.attemptId, errorMessage: c.errorMessage };
  }));
  const access = useKine(registrationAvailable);
  const [dialog, setDialog] = useState<'lock' | 'upload' | 'generate' | 'view' | 'remove' | null>(null);
  const [lockTakes, setLockTakes] = useState<TakeOption[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stream = `project:${projectId}` as const;
  const locked = v.lockedAt !== null;
  const canRegisterNow = kind === 'character' && locked && v.identityStatus !== 'active' && v.identityStatus !== 'processing' && v.identityStatus !== 'pending';
  const assetId = card.assetId !== '' ? card.assetId : v.lockedAssetId;
  const pk = previewKind(card.state, assetId);
  const src = assetId === '' ? '' : imageUrl(projectId, assetId);

  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const openLock = (): void => {
    setLockTakes(readyTakes(kineStore.getState().entities['takes'], v.cardId));
    setDialog('lock');
  };
  const remove = (): void => {
    setBusy(true);
    setError(null);
    getKine()
      .command('look.delete', { lookId }, stream)
      .then(() => onRemoved?.())
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => {
        setBusy(false);
        setDialog(null);
      });
  };

  return (
    <section className={css['stack']} data-testid="variant-section" data-look-id={lookId} data-locked={locked ? 'true' : 'false'} aria-label={v.name}>
      <h3 className="k-node__title">{v.name}</h3>
      <SheetPreview
        kind={pk}
        src={src}
        name={v.name}
        errorMessage={card.errorMessage}
        busy={busy}
        onOpen={() => setDialog('view')}
        onRetry={() => run(() => sendCardCommand({ projectId, attemptId: card.attemptId }, v.cardId, 'retry'))}
      />
      <div className={`nodrag ${css['actions']}`}>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy || locked} onClick={() => setDialog('upload')}>
          <Icon name="upload" size={15} />
          Upload
        </button>
        <button className="k-btn k-btn--outline k-btn--sm" type="button" disabled={busy || locked} onClick={() => setDialog('generate')}>
          <Icon name="sparkle" size={15} />
          Generate with AI
        </button>
        {pk === 'image' ? (
          locked ? (
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={() => run(() => getKine().command('look.lock', unlockPayload(lookId), stream))}>
              Unlock
            </button>
          ) : (
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={openLock}>
              <Icon name="lock" size={15} />
              Lock
            </button>
          )
        ) : null}
        {canRegisterNow ? (
          <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={() => run(() => getKine().command('look.registerIdentity', { lookId }, stream))}>
            Register identity
          </button>
        ) : null}
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={() => setDialog('remove')}>
          <Icon name="trash" size={15} />
          Remove
        </button>
      </div>
      <IdentityBadge status={v.identityStatus} error={v.identityError} />
      {v.voiceRefAssetId !== '' ? (
        <div className="k-node__line" data-testid="voice-reference">
          <Icon name="mic" size={13} />
          Voice reference
        </div>
      ) : null}
      {canRegisterNow ? <div className="k-node__line">{REAL_PERSON_NOTICE}</div> : null}
      {error !== null ? (
        <div role="alert">
          <Badge tone="danger">{error}</Badge>
        </div>
      ) : null}
      {dialog === 'lock' ? (
        <LockDialog projectId={projectId} lookId={lookId} takes={lockTakes} currentTakeId={v.currentTakeId} canRegister={showRegisterToggle(kind, access)} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'upload' ? <UploadSheetPanel projectId={projectId} subjectId={subjectId} lookId={lookId} defaultName={v.name} onClose={() => setDialog(null)} /> : null}
      {dialog === 'generate' ? (
        <GenerateSheetPanel projectId={projectId} subjectId={subjectId} subjectName={subjectName} kind={kind} lookId={lookId} defaultName={v.name} lockedNames={lockedNames} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === 'view' ? <SheetViewer title={v.name} src={src} onClose={() => setDialog(null)} /> : null}
      {dialog === 'remove' ? (
        <Dialog title="Remove variant" onClose={() => setDialog(null)}>
          <RemoveLookDialogView name={v.name} busy={busy} onCancel={() => setDialog(null)} onRemove={remove} />
        </Dialog>
      ) : null}
    </section>
  );
});
