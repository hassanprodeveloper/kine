// Looks of one subject (13 §4): per look its sheet card, lock state, identity status and the actions
// Upload, Generate, Lock / Unlock and Register identity. `LookRow {lookId}` reads its own fields with one shallow
// selector, so one `look.upserted` re-renders exactly that row (Q-1-106).
// Design (canvas-nodes.md "Sheets", reference/canvas-full-pipeline.html, canvas-node-spec.html): one `k-well` image for the
// selected look, the looks as `k-mini` chips (switching a chip switches the image), the dashed add chip with its menu
// (AddVariantMenu), then the `k-node__line` notes. A node with no sheet draws both choices in place of the image (W13).
// Upload opens UploadSheetPanel (W12, S4-T02: `sheet.upload` makes the named variant); Generate with AI opens GenerateSheetPanel
// (S4-T04: `sheet.generate` makes the named variant). Rows of the other looks stay mounted, hidden, so each keeps its own selector and dialogs.
import { Fragment, memo, useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { GenerationCard } from '../cards/GenerationCard';
import { getKine } from '../kine';
import { Icon } from '../shell/icons';
import { kineStore, useKine } from '../store';
import type { KineState } from '../store/types';
import { Badge } from '../ui';
import { pressKey } from '../ui/pressKey';
import { AddVariantMenu } from './AddVariantMenu';
import { IdentityBadge } from './IdentityBadge';
import { LockDialog, REAL_PERSON_NOTICE, showRegisterToggle } from './LockDialog';
import { GenerateSheetPanel } from './GenerateSheetPanel';
import { UploadSheetPanel } from './UploadSheetPanel';
import { lookIdsKey, readyTakes, registrationAvailable, selectLookView, sheetCardState, type TakeOption } from './select';

/** The list and the shown row add no box of their own: their children sit directly in the `k-node__body` column and take its gap. */
const CONTENTS = { display: 'contents' } as const;

/** The image note under the well, per sheet type (reference/canvas-full-pipeline.html). */
const NOTE: Record<string, string> = {
  character: 'One image: front, back, face',
  location: 'One wide establishing image',
  prop: 'One image: front, side, back, detail',
};

/** The dashed add chip: "+ Look" on characters, "+ Variant" on locations and props (canvas-nodes.md "Sheets"). */
export const addChipLabel = (kind: string): string => (kind === 'character' ? '+ Look' : '+ Variant');

/** Name of a variant created from the add menu or the empty node (A-30): the design has no name field on the node. */
export const defaultLookName = (kind: string, count: number): string => `${kind === 'character' ? 'Look' : 'Variant'} ${count + 1}`;

/** The empty node's body (canvas-node-spec.html "Empty character"): a dashed well, both creation paths, the note. */
function NoSheet({ busy, onUpload, onGenerate }: { busy: boolean; onUpload(): void; onGenerate(): void }) {
  return (
    <>
      <div className="k-well k-well--empty" style={{ height: 124 }}>
        No sheet yet
      </div>
      <div className="nodrag" style={{ display: 'flex', gap: 8 }}>
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={onUpload}>
          <Icon name="upload" size={15} />
          Upload
        </button>
        <button className="k-btn k-btn--outline k-btn--sm" type="button" disabled={busy} onClick={onGenerate}>
          <Icon name="sparkle" size={15} />
          Generate with AI
        </button>
      </div>
      <div className="k-node__line">One image per variant.</div>
    </>
  );
}

export interface LookRowProps {
  projectId: string;
  lookId: string;
  kind: string;
  /** The look the node shows; the other rows render hidden. */
  selected?: boolean;
  /** The chip row, drawn between the actions and the notes of the selected row. */
  chips?: ReactNode;
  /** Opens the Upload sheet panel (W12); the list owns it because Upload names a new variant. */
  onUpload?(): void;
  onGenerate?(): void;
}

const noop = (): void => undefined;

/** The `look.lock` payload the Unlock button sends (03 §3). */
export const unlockPayload = (lookId: string) => ({ action: 'unlock' as const, lookId });

export const LookRow = memo(function LookRow({ projectId, lookId, kind, selected = true, chips, onUpload, onGenerate }: LookRowProps) {
  const v = useKine(useShallow((s) => selectLookView(s, lookId)));
  const cardState = useKine((s) => sheetCardState(s, lookId));
  const access = useKine(registrationAvailable);
  const [dialog, setDialog] = useState<'lock' | null>(null);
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
  const unlock = (): void => run(() => getKine().command('look.lock', unlockPayload(lookId), stream));
  const register = (): void => run(() => getKine().command('look.registerIdentity', { lookId }, stream));
  const openLock = (): void => {
    setLockTakes(readyTakes(kineStore.getState().entities['takes'], v.cardId));
    setDialog('lock');
  };

  return (
    <div style={selected ? CONTENTS : undefined} hidden={!selected} data-testid="look-row" data-look-id={lookId} data-locked={locked ? 'true' : 'false'}>
      {noSheet ? (
        <>
          <NoSheet busy={busy || locked} onUpload={onUpload ?? noop} onGenerate={onGenerate ?? noop} />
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
          <div className="nodrag" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {locked ? (
              <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={unlock}>
                Unlock
              </button>
            ) : (
              <button className="k-btn k-btn--secondary k-btn--sm" type="button" disabled={busy} onClick={openLock}>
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
        </>
      )}
      {chips}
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
  busy: boolean;
  error: string | null;
  /** The two add choices (menu items; Upload and Generate with AI of the empty node). */
  onAddGenerate(): void;
  onAddUpload(): void;
  /** One look row; `chips` goes to the selected row only. */
  renderRow(lookId: string, selected: boolean, chips: ReactNode): ReactNode;
  renderChip?(lookId: string, selected: boolean): ReactNode;
}

export function LookListView(p: LookListViewProps) {
  const shown = p.selected !== undefined && p.lookIds.includes(p.selected) ? p.selected : (p.lookIds[0] ?? '');
  const chips = (
    <div className="nodrag" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {p.lookIds.map((id) => (
        <Fragment key={id}>{p.renderChip?.(id, id === shown)}</Fragment>
      ))}
      <AddVariantMenu label={addChipLabel(p.kind ?? 'character')} disabled={p.busy} onGenerate={p.onAddGenerate} onUpload={p.onAddUpload} />
    </div>
  );
  return (
    <div style={CONTENTS} data-testid="look-list">
      {p.lookIds.map((id) => (
        <Fragment key={id}>{p.renderRow(id, id === shown, id === shown ? chips : null)}</Fragment>
      ))}
      {p.lookIds.length === 0 ? <NoSheet busy={p.busy} onUpload={p.onAddUpload} onGenerate={p.onAddGenerate} /> : null}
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

/** Names of the subject's locked variants, joined with U+0000 so the selector result is a primitive. */
function lockedNamesKey(s: KineState, subjectId: string): string {
  const out: string[] = [];
  for (const l of Object.values(s.entities['looks'] ?? {}) as { subject_id?: string; locked_at?: number | null; name?: string }[])
    if (l.subject_id === subjectId && typeof l.locked_at === 'number' && typeof l.name === 'string') out.push(l.name);
  return out.join('\u0000');
}

export function LookList({ projectId, subjectId, kind, selected, onSelect }: LookListProps) {
  const key = useKine((s) => lookIdsKey(s, subjectId));
  const lookIds = useMemo(() => (key === '' ? [] : key.split(',')), [key]);
  const [own, setOwn] = useState('');
  const [generating, setGenerating] = useState(false);
  const subjectName = useKine((s) => ((s.entities['subjects']?.[subjectId] as { name?: string } | undefined)?.name) ?? '');
  const lockedKey = useKine((s) => lockedNamesKey(s, subjectId));
  const [uploading, setUploading] = useState(false);
  const pick = onSelect ?? setOwn;
  /** Generate names the variant in its panel, so nothing is created until Generate sheet (the engine makes the look). */
  const addGenerate = (): void => setGenerating(true);
  /** Upload names the variant in its panel, so nothing is created until Add (the panel's command makes the look). */
  const addUpload = (): void => setUploading(true);
  return (
    <>
      <LookListView
        lookIds={lookIds}
        selected={selected ?? own}
        kind={kind}
        busy={false}
        error={null}
        onAddGenerate={addGenerate}
        onAddUpload={addUpload}
        renderRow={(id, isShown, chips) => <LookRow projectId={projectId} lookId={id} kind={kind} selected={isShown} chips={chips} onUpload={addUpload} onGenerate={addGenerate} />}
        renderChip={(id, isShown) => <LookChip lookId={id} selected={isShown} onSelect={pick} />}
      />
      {uploading ? (
        <UploadSheetPanel projectId={projectId} subjectId={subjectId} defaultName={defaultLookName(kind, lookIds.length)} onAdded={pick} onClose={() => setUploading(false)} />
      ) : null}
      {generating ? (
        <GenerateSheetPanel
          projectId={projectId}
          subjectId={subjectId}
          subjectName={subjectName}
          kind={kind}
          defaultName={defaultLookName(kind, lookIds.length)}
          lockedNames={lockedKey === '' ? [] : lockedKey.split('\u0000')}
          onClose={() => setGenerating(false)}
        />
      ) : null}
    </>
  );
}
