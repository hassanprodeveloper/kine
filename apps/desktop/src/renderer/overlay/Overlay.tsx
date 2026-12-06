// Take detail overlay (13 §6, thin-path subset): the player (proxy ⇄ original), the final prompt, model, provider, settings, timing,
// provider job id, the file's display path + Reveal, and the attempts history with errors. One data source: `take.detail`.
// It is lazy-loaded (13 §8). No path, URL or key ever reaches here: media is `app-media://` by asset id (03 §7), Reveal is a command.
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type Ref } from 'react';
import { FolderOpen, Loader, TriangleAlert, X } from 'lucide-react';
import { ContentRewriteOutputSchema, type ContentRewriteOutput, type Pin } from '@kine/schema';
import type { TakeDetailResult } from '@kine/schema';
import { getKine } from '../kine';
import { useKine } from '../store';
import { Badge, EmptyState, SectionHeader, type BadgeTone } from '../ui';
import { Button, Dialog, Heading, IconButton, Modal, PlayerBar, TextField, ToggleButton, ToggleButtonGroup } from '../ui/kit';
import { REPORT_ON_OPEN_KEY } from './report-key';
import TakeReview from './TakeReview';
import TakeEndState from './TakeEndState';
import ReportIssue, { pinFromClick, pinFromTime } from './ReportIssue';
import TakeCompare from './TakeCompare';
import TakeStrip, { type StripTake } from './TakeStrip';
import styles from './Overlay.module.css';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

export type Variant = 'proxy' | 'original';

/** `app-media://p/<projectId>/<assetId>?v=<variant>` (03 §7). */
export const mediaUrl = (projectId: string, assetId: string, variant: Variant): string => `app-media://p/${projectId}/${assetId}?v=${variant}`;

/** `1.5 s`, `42 s`, `2 min 5 s`. */
export function formatDuration(ms: number): string {
  if (ms < 10_000) return `${(Math.max(ms, 0) / 1000).toFixed(1)} s`;
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

const stamp = (ms: number): string => new Date(ms).toLocaleString();

/** Submitted = the last attempt that was submitted; finished = the take's; job id = the latest attempt that has one. */
export function timingOf(d: Pick<TakeDetailResult, 'take' | 'attempts'>): { submittedAt: number | null; finishedAt: number | null; durationMs: number | null; providerJobId: string | null } {
  const sent = [...d.attempts].reverse().find((a) => a.submittedAt !== null);
  const submittedAt = sent?.submittedAt ?? null;
  const finishedAt = d.take.finishedAt;
  return {
    submittedAt,
    finishedAt,
    durationMs: submittedAt !== null && finishedAt !== null ? finishedAt - submittedAt : null,
    providerJobId: [...d.attempts].reverse().find((a) => a.providerJobId !== null)?.providerJobId ?? null,
  };
}

export const toneForState = (state: string): BadgeTone =>
  state === 'ready' ? 'success' : state === 'failed' || state === 'lost' ? 'danger' : state === 'paused' || state === 'unknown' ? 'warning' : state === 'cancelled' || state === 'waiting' ? 'neutral' : 'accent';

/** V14-T10: true when the take's latest failed attempt was a provider content rejection; only then is Rewrite offered. */
export function isContentRejected(attempts: TakeDetailResult['attempts']): boolean {
  const failed = [...attempts].reverse().find((a) => a.state === 'failed');
  return failed?.error?.code === 'content_rejected';
}

export interface RewriteProposalViewProps {
  proposal: ContentRewriteOutput;
  editing: boolean;
  /** The prompt text as the user edits it. */
  draft: string;
  busy: boolean;
  error: string | null;
  saved: boolean;
  onAccept(): void;
  onEdit(): void;
  onDraft(v: string): void;
  onDismiss(): void;
}

/** The proposed rewrite: the change note, the new prompt, and Accept / Edit / Dismiss. Generate is never part of it (DL-50). */
export function RewriteProposalView({ proposal, editing, draft, busy, error, saved, onAccept, onEdit, onDraft, onDismiss }: RewriteProposalViewProps) {
  return (
    <div className={styles['section']} data-testid="rewrite-proposal">
      <SectionHeader>Proposed rewrite</SectionHeader>
      <p data-testid="rewrite-note">{proposal.changeNote}</p>
      {editing ? <TextField aria-label="Rewritten prompt" value={draft} onChange={onDraft} /> : <p data-testid="rewrite-prompt">{draft}</p>}
      {saved ? <span className={`${styles['attemptMeta']} caption caption`}>Saved to the shot. Press Generate when you are ready.</span> : null}
      {error !== null ? <span className={`${styles['error']} caption caption`} role="alert">{error}</span> : null}
      <div className={styles['location']}>
        <Button variant="primary" isDisabled={busy || saved || draft.trim() === ''} onPress={onAccept}>Accept</Button>
        <Button isDisabled={busy || saved || editing} onPress={onEdit}>Edit</Button>
        <Button variant="quiet" isDisabled={busy} onPress={onDismiss}>Dismiss</Button>
      </div>
    </div>
  );
}

/** Runs `take.contentRewrite`, reads the proposal with `llm.runResult`, and writes an accepted one with `shot.update`. */
export function RewritePanel({ projectId, takeId, shotId, onClose }: { projectId: string; takeId: string; shotId: string; onClose(): void }) {
  const stream = `project:${projectId}` as const;
  const [proposal, setProposal] = useState<ContentRewriteOutput | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(true);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const fail = (err: unknown): void => void (live && (setError(err instanceof Error ? err.message : String(err)), setBusy(false)));
    getKine()
      .command('take.contentRewrite', { takeId }, stream)
      .then((res) => getKine().query('llm.runResult', { runId: (res as { runId: string }).runId }, stream))
      .then((raw) => {
        const parsed = ContentRewriteOutputSchema.safeParse(raw);
        if (!live) return;
        if (!parsed.success) throw new Error('No rewrite came back');
        setProposal(parsed.data);
        setDraft(parsed.data.prompt);
        setBusy(false);
      })
      .catch(fail);
    return () => {
      live = false;
    };
  }, [takeId, stream]);
  const accept = (): void => {
    if (proposal === null) return;
    setBusy(true);
    setError(null);
    getKine()
      .command('shot.update', { shotId, spec: proposal.spec, prompt: draft.trim() }, stream)
      .then(() => setSaved(true))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  if (proposal === null) {
    return (
      <div className={styles['section']} data-testid="rewrite-pending">
        {error === null ? <span className={`${styles['attemptMeta']} caption caption`}>Claude is rewriting the prompt…</span> : <span className={`${styles['error']} caption caption`} role="alert">{error}</span>}
        {error !== null ? <Button variant="quiet" onPress={onClose}>Dismiss</Button> : null}
      </div>
    );
  }
  return <RewriteProposalView proposal={proposal} editing={editing} draft={draft} busy={busy} error={error} saved={saved} onAccept={accept} onEdit={() => setEditing(true)} onDraft={setDraft} onDismiss={onClose} />;
}

export interface OverlayViewProps {
  projectId: string;
  detail: TakeDetailResult;
  variant: Variant;
  onVariant(v: Variant): void;
  onClose(): void;
  onReveal(): void;
  revealBusy: boolean;
  revealError: string | null;
  /** Called by the player when its metadata is loaded (keeps the playhead across a proxy ⇄ original switch). */
  videoRef?: Ref<HTMLVideoElement>;
  onLoaded?(): void;
  /** The card's takes in order, with the one shown; the strip is omitted when there are none. */
  takes?: StripTake[];
  onSelectTake?(id: string): void;
  /** DL-99 (5): the card's current take, Restore on another one, and Compare with a second take. */
  currentTakeId?: string;
  onRestore?(id: string): void;
  onCompare?(otherId: string): void;
  /** A revised take that is ready can be compared with the take it was made from. */
  onComparePrevious?(): void;
  /** V14-T08, 04 §6: Finalize a native draft; disabled once `detail.expiresAt` has passed. `now` is a test seam. */
  onFinalize?(): void;
  finalizeError?: string | null;
  /** `take.approve` from the overlay: a ready take is approved here, then Finalize unlocks (04 §6). */
  onApprove?(): void;
  approveError?: string | null;
  now?: number;
  /** A failed Restore or Accept. */
  selectError?: string | null;
  /** When set, the body shows the two takes side by side instead of the player and details. */
  compare?: ReactNode;
  /** DL-99: the "Report issue" action (shown on a ready take), the open report panel and the image click that pins it. */
  onReport?(): void;
  reportPanel?: ReactNode;
  onImageClick?(e: MouseEvent<HTMLImageElement>): void;
  /** V14-T10: Rewrite after a content rejection, and the open proposal. */
  onRewrite?(): void;
  rewritePanel?: ReactNode;
  /** V9-T09: the Review section (a ready shot video take), below Report issue. */
  reviewPanel?: ReactNode;
}


export function OverlayView({ projectId, detail, variant, onVariant, onClose, onReveal, revealBusy, revealError, videoRef, onLoaded, takes = [], onSelectTake, currentTakeId, onRestore, onCompare, onComparePrevious, selectError, compare, onReport, reportPanel, onImageClick, onRewrite, rewritePanel, reviewPanel, onFinalize, finalizeError, onApprove, approveError, now = Date.now() }: OverlayViewProps) {
  const { take, request, media, attempts } = detail;
  const expired = detail.expiresAt != null && detail.expiresAt <= now;
  const time = timingOf(detail);
  const settings = Object.entries(request.settings);
  return (
      <Dialog aria-label={`Take ${take.number} detail`} data-testid="take-overlay" className={`react-aria-Dialog ${styles['dialog']}`}>
      <header className={styles['header']}>
        <Heading slot="title" level={2} className={`${styles['heading']} body-strong body-strong`}>{`Take ${take.number}`}</Heading>
        <Badge tone={toneForState(take.status)}>{take.status}</Badge>
        {take.approvedAt !== null ? <Badge tone="success">Approved</Badge> : null}
        {approveError != null ? <Badge tone="danger">{approveError}</Badge> : null}
        <span className={`${styles['hint']} overline overline`}>Esc to close</span>
        {onApprove !== undefined && take.status === 'ready' && take.approvedAt === null ? <Button variant="primary" onPress={onApprove}>Approve</Button> : null}
        {onComparePrevious !== undefined && media !== null && take.status === 'ready' ? <Button onPress={onComparePrevious}>Compare</Button> : null}
        {onReport !== undefined && media !== null && take.status === 'ready' ? <Button onPress={onReport}>Report issue</Button> : null}
        <IconButton icon={X} aria-label="Close" onPress={() => onClose()} />
      </header>
      {compare !== undefined && compare !== null ? compare : null}
      <div className={styles['body']} hidden={compare !== undefined && compare !== null}>
        <section className={styles['stage']} aria-label="Player">
          {media !== null && media.kind === 'video' ? (
            <OverlayVideo key={variant} videoRef={videoRef} src={mediaUrl(projectId, media.assetId, variant)} variant={variant} label={`Take ${take.number} player`} fps={typeof request.settings['fps'] === 'number' ? request.settings['fps'] : undefined} onLoaded={onLoaded} />
          ) : (
            <div className={styles['player']}>
              {media === null ? (
                <EmptyState icon={<TriangleAlert {...ICON} />} title="No video yet" subtitle={`This take is ${take.status}.`} />
              ) : (
                <img className={styles['media']} key={variant} src={mediaUrl(projectId, media.assetId, variant)} alt={`Take ${take.number}`} onClick={onImageClick} />
              )}
            </div>
          )}
          {media !== null ? (
            <div className={styles['variants']}>
              <ToggleButtonGroup aria-label="Playback source" selectionMode="single" disallowEmptySelection selectedKeys={[variant]} onSelectionChange={(keys) => { const k = [...keys][0]; if (k === 'proxy' || k === 'original') onVariant(k); }}>
                <ToggleButton id="proxy" isDisabled={!media.hasProxy}>Proxy</ToggleButton>
                <ToggleButton id="original">Original</ToggleButton>
              </ToggleButtonGroup>
              <span className={`${styles['note']} caption caption`}>{media.hasProxy ? 'Proxy is the small preview copy; Original is the file as generated.' : 'No proxy for this take: Original plays.'}</span>
            </div>
          ) : null}
        </section>

        <aside className={styles['panel']} aria-label="Details">
          {reportPanel}
          <div className={styles['section']}>
            <SectionHeader>Prompt</SectionHeader>
            <pre className={`${styles['prompt']} caption caption`}>{request.prompt === '' ? 'No prompt' : request.prompt}</pre>
          </div>

          <div className={styles['section']}>
            <SectionHeader>Model</SectionHeader>
            <dl className={`${styles['facts']} body-sm body-sm`}>
              <dt>Model</dt>
              <dd>{take.modelId ?? 'Unknown'}</dd>
              <dt>Provider</dt>
              <dd>{take.provider ?? 'Unknown'}</dd>
              <dt>Kind</dt>
              <dd>{take.kind}</dd>
              {request.durationSec !== null ? (
                <>
                  <dt>Length</dt>
                  <dd>{`${request.durationSec} s`}</dd>
                </>
              ) : null}
              {settings.map(([k, v]) => (
                <Setting key={k} name={k} value={v} />
              ))}
            </dl>
          </div>

          {detail.lessonsUsed.length === 0 ? null : (
            <div className={styles['section']} data-testid="lessons-used">
              <SectionHeader>Lessons used</SectionHeader>
              <ul className={`${styles['prompt']} caption caption`}>
                {detail.lessonsUsed.map((l) => (
                  <li key={l.id}>{l.text}</li>
                ))}
              </ul>
            </div>
          )}

          <div className={styles['section']}>
            <SectionHeader>Timing</SectionHeader>
            <dl className={`${styles['facts']} body-sm body-sm`}>
              <dt>Submitted</dt>
              <dd>{time.submittedAt === null ? 'Not yet' : stamp(time.submittedAt)}</dd>
              <dt>Finished</dt>
              <dd>{time.finishedAt === null ? 'Not yet' : stamp(time.finishedAt)}</dd>
              <dt>Duration</dt>
              <dd>{time.durationMs === null ? 'Not yet' : formatDuration(time.durationMs)}</dd>
              <dt>Job ID</dt>
              <dd className={`${styles['mono']} caption caption`} data-testid="provider-job-id">
                {time.providerJobId ?? 'Not assigned'}
              </dd>
              {detail.usage !== null ? (
                Object.entries(detail.usage).map(([k, v]) => <Setting key={`usage-${k}`} name={`Usage ${k}`} value={v} />)
              ) : (
                <Setting name="Usage" value="No usage reported" />
              )}
            </dl>
          </div>

          <div className={styles['section']}>
            <SectionHeader>File</SectionHeader>
            <div className={styles['location']}>
              <span className={`${styles['mono']} caption caption`} data-testid="file-location">
                {detail.file?.displayPath ?? 'Not saved yet'}
              </span>
              <Button isDisabled={media === null || revealBusy} onPress={onReveal}>
                <FolderOpen {...ICON} />
                <span>Reveal</span>
              </Button>
            </div>
            {take.kind === 'draft' && detail.expiresAt != null && onFinalize !== undefined ? (
              <div className={styles['location']}>
                {detail.expiryWarning === true ? (
                  <Badge tone="warning">
                    <span data-testid="expiry-warning">{expired ? 'This draft has expired and can no longer be finalized.' : `Finalize before ${new Date(detail.expiresAt).toLocaleDateString()}: the provider deletes drafts after 14 days.`}</span>
                  </Badge>
                ) : null}
                {/* 04 §6: only an approved take finalizes (approved -> finalizing). */}
                <Button isDisabled={expired || take.status !== 'ready' || take.approvedAt === null} onPress={onFinalize}>
                  Finalize
                </Button>
                {take.approvedAt === null && !expired ? <span className={`${styles['note']} caption caption`}>Approve this take to finalize it.</span> : null}
                {finalizeError != null ? <Badge tone="danger">{finalizeError}</Badge> : null}
              </div>
            ) : null}
            {revealError !== null ? (
              <div className={styles['alert']} role="alert">
                <Badge tone="danger">{revealError}</Badge>
              </div>
            ) : null}
          </div>

          {onRewrite !== undefined && isContentRejected(attempts) && rewritePanel == null ? (
            <div className={styles['section']}>
              <Button onPress={onRewrite}>Rewrite</Button>
            </div>
          ) : null}
          {rewritePanel}
          {reviewPanel}
          <div className={styles['section']}>
            <SectionHeader>{`Attempts (${attempts.length})`}</SectionHeader>
            <ol className={styles['attempts']} data-testid="attempts">
              {attempts.map((a) => (
                <li key={a.id} className={`${styles['attempt']} body-sm body-sm`} data-testid="attempt">
                  <div className={styles['attemptHead']}>
                    <span>{`Attempt ${a.number}`}</span>
                    <Badge tone={toneForState(a.state)}>{a.state}</Badge>
                    <span className={`${styles['attemptMeta']} caption caption`}>{a.trigger === 'user' ? 'by you' : a.trigger.replace('_', ' ')}</span>
                  </div>
                  <span className={`${styles['attemptMeta']} caption caption`}>{`Started ${stamp(a.createdAt)}`}</span>
                  {a.error !== null ? (
                    <span className={`${styles['error']} caption caption`} data-testid="attempt-error">{`${a.error.code}: ${a.error.message} (${stamp(a.error.at)})`}</span>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
      {selectError !== null && selectError !== undefined && compare === null ? (
        <div className={styles['alert']} role="alert">
          <Badge tone="danger">{selectError}</Badge>
        </div>
      ) : null}
      {takes.length > 0 && onSelectTake !== undefined ? (
        <footer className={styles['strip']}>
          <TakeStrip takes={takes} selectedId={take.id} onSelect={onSelectTake} currentId={currentTakeId} onRestore={onRestore} onCompare={onCompare} />
        </footer>
      ) : null}
      </Dialog>
  );
}

/** The take's video with the kit PlayerBar under it. The bar reads the video through a ref object, so a callback `videoRef` from the parent is fed too. */
function OverlayVideo({ videoRef, src, variant, label, fps, onLoaded }: { videoRef?: Ref<HTMLVideoElement>; src: string; variant: Variant; label: string; fps?: number; onLoaded?(): void }) {
  const local = useRef<HTMLVideoElement | null>(null);
  const setRef = useCallback(
    (el: HTMLVideoElement | null) => {
      local.current = el;
      if (typeof videoRef === 'function') videoRef(el);
      else if (videoRef != null) (videoRef as { current: HTMLVideoElement | null }).current = el;
    },
    [videoRef],
  );
  return (
    <>
      <div className={styles['player']}>
        <video className={styles['media']} ref={setRef} src={src} tabIndex={-1} preload="metadata" onLoadedMetadata={onLoaded} data-variant={variant} aria-label={label} />
      </div>
      <PlayerBar videoRef={local} fps={fps} />
    </>
  );
}

function Setting({ name, value }: { name: string; value: unknown }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>{typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : JSON.stringify(value)}</dd>
    </>
  );
}

export interface OverlayProps {
  projectId: string;
  takeId: string;
  onClose(): void;
}

/** V9-T09: the Review section belongs to a ready video take (a shot video take); an image take has none. */
export const hasReviewSection = (d: TakeDetailResult): boolean => d.media?.kind === 'video' && d.take.status === 'ready';

/** The overlay of one take: loads `take.detail` and reloads when the take's attempts change on the project stream. */
export default function Overlay({ projectId, takeId: openedTakeId, onClose }: OverlayProps) {
  const [takeId, setTakeId] = useState(openedTakeId);
  // The take mirrors every attempt transition (status, finished_at, output), so a retry or a finished download refreshes the view
  // without scanning the attempts map.
  const live = useKine((s) => {
    const take = s.entities['takes']?.[takeId] as { status?: string; finished_at?: number | null; output_asset_id?: string | null } | undefined;
    return `${take?.status}|${take?.finished_at}|${take?.output_asset_id}`;
  });
  const allTakes = useKine((s) => s.entities['takes']) as Record<string, Record<string, unknown>> | undefined;
  const [detail, setDetail] = useState<TakeDetailResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [variant, setVariant] = useState<Variant>('proxy');
  const [revealBusy, setRevealBusy] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(() => (globalThis as Record<string, unknown>)[REPORT_ON_OPEN_KEY] === openedTakeId);
  const [pin, setPin] = useState<Pin | null>(null);
  const [compareWith, setCompareWith] = useState<{ next: TakeDetailResult; current: TakeDetailResult } | null>(null);
  const [selectBusy, setSelectBusy] = useState(false);
  const [selectError, setSelectError] = useState<string | null>(null);
  const [rewriting, setRewriting] = useState(false);
  const shotId = useKine((s) => {
    const sid = (s.entities['cards']?.[detail?.take.cardId ?? ''] as Record<string, unknown> | undefined)?.['shot_id'];
    return typeof sid === 'string' ? sid : '';
  });
  const video = useRef<HTMLVideoElement | null>(null);
  const resume = useRef(0);

  useEffect(() => {
    let active = true;
    setLoadError(null);
    getKine()
      .query('take.detail', { takeId }, `project:${projectId}`)
      .then((d) => active && setDetail(d))
      .catch((err: unknown) => active && setLoadError(err instanceof Error ? err.message : String(err)));
    return () => void (active = false);
  }, [projectId, takeId, live, attempt]);

  useEffect(() => {
    delete (globalThis as Record<string, unknown>)[REPORT_ON_OPEN_KEY];
  }, []);

  const strip = useMemo<StripTake[]>(() => {
    const cardId = detail?.take.cardId;
    if (cardId === undefined) return [];
    return Object.entries(allTakes ?? {})
      .filter(([, t]) => t['card_id'] === cardId)
      .map(([id, t]) => ({ id, number: Number(t['number']), kind: t['kind'] as StripTake['kind'] }))
      .sort((a, b) => a.number - b.number);
  }, [allTakes, detail?.take.cardId]);

  const cardId = detail?.take.cardId;
  const currentTakeId = useKine((s) => {
    const card = cardId === undefined ? undefined : (s.entities['cards']?.[cardId] as { current_take_id?: string | null } | undefined);
    return card?.current_take_id ?? undefined;
  });
  const parentId = (allTakes?.[takeId]?.['parent_take_id'] as string | null | undefined) ?? null;

  /** `take.select` (Accept and Restore): sets the card's current take. */
  const select = (id: string, done?: () => void): void => {
    setSelectBusy(true);
    setSelectError(null);
    getKine()
      .command('take.select', { takeId: id }, `project:${projectId}`)
      .then(() => done?.())
      .catch((err: unknown) => setSelectError(err instanceof Error ? err.message : String(err)))
      .finally(() => setSelectBusy(false));
  };
  /** Loads both takes' details, then shows them side by side: `nextId` is the new one, `currentId` the one it is judged against. */
  const openCompare = (nextId: string, currentId: string): void => {
    const q = (id: string) => getKine().query('take.detail', { takeId: id }, `project:${projectId}`);
    setSelectError(null);
    Promise.all([q(nextId), q(currentId)])
      .then(([next, current]) => setCompareWith({ next, current }))
      .catch((err: unknown) => setSelectError(err instanceof Error ? err.message : String(err)));
  };

  const hasProxy = detail?.media?.hasProxy ?? false;
  const shown: Variant = variant === 'proxy' && !hasProxy ? 'original' : variant;

  const reveal = (): void => {
    const assetId = detail?.media?.assetId;
    if (assetId === undefined) return;
    setRevealBusy(true);
    setRevealError(null);
    getKine()
      .command('media.reveal', { assetId }, `project:${projectId}`)
      .catch((err: unknown) => setRevealError(err instanceof Error ? err.message : String(err)))
      .finally(() => setRevealBusy(false));
  };

  const finalize = (): void => {
    setFinalizeError(null);
    getKine()
      .command('take.finalize', { takeId }, `project:${projectId}`)
      .catch((err: unknown) => setFinalizeError(err instanceof Error ? err.message : String(err)));
  };

  const approve = (): void => {
    setApproveError(null);
    getKine()
      .command('take.approve', { takeId }, `project:${projectId}`)
      .then(() => setAttempt((n) => n + 1)) // approved_at is not in `live`: reload the detail
      .catch((err: unknown) => setApproveError(err instanceof Error ? err.message : String(err)));
  };

  return (
    <Modal isOpen onOpenChange={(open) => { if (!open) onClose(); }} isDismissable={false} className={`react-aria-Modal ${styles['modal']}`}>
      {detail !== null ? (
        <OverlayView
          projectId={projectId}
          detail={detail}
          variant={shown}
          onVariant={(v) => {
            resume.current = video.current?.currentTime ?? 0;
            setVariant(v);
          }}
          onClose={onClose}
          onReveal={reveal}
          onFinalize={finalize}
          finalizeError={finalizeError}
          onApprove={approve}
          approveError={approveError}
          revealBusy={revealBusy}
          revealError={revealError}
          videoRef={video}
          onReport={() => setReporting(true)}
          onRewrite={shotId === '' ? undefined : () => setRewriting(true)}
          reviewPanel={
            hasReviewSection(detail) ? (
              <>
                <TakeReview key={takeId} projectId={projectId} takeId={takeId} onClose={onClose} />
                <TakeEndState key={`end-${takeId}`} projectId={projectId} takeId={takeId} />
              </>
            ) : null
          }
          rewritePanel={rewriting && shotId !== '' ? <RewritePanel key={takeId} projectId={projectId} takeId={takeId} shotId={shotId} onClose={() => setRewriting(false)} /> : null}
          onImageClick={(e) => {
            if (reporting) setPin(pinFromClick(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY));
          }}
          reportPanel={
            reporting ? (
              <ReportIssue
                key={takeId}
                projectId={projectId}
                takeId={takeId}
                pin={pin}
                onClearPin={() => setPin(null)}
                canPinTime={detail.media?.kind === 'video'}
                onPinTime={() => setPin(pinFromTime(video.current?.currentTime ?? 0))}
                onClose={() => {
                  setReporting(false);
                  setPin(null);
                }}
              />
            ) : null
          }
          takes={strip}
          onSelectTake={setTakeId}
          currentTakeId={currentTakeId}
          onRestore={(id) => select(id)}
          onCompare={(other) => openCompare(takeId, other)}
          onComparePrevious={parentId === null ? undefined : () => openCompare(takeId, parentId)}
          selectError={selectError}
          compare={
            compareWith !== null ? (
              <TakeCompare
                projectId={projectId}
                next={compareWith.next}
                current={compareWith.current}
                busy={selectBusy}
                error={selectError}
                onKeep={() => setCompareWith(null)}
                onAccept={() => select(compareWith.next.take.id, () => setCompareWith(null))}
              />
            ) : null
          }
          onLoaded={() => {
            if (video.current !== null && resume.current > 0) video.current.currentTime = resume.current;
            resume.current = 0;
          }}
        />
      ) : (
          <Dialog aria-label="Take detail" data-testid="take-overlay" className={`react-aria-Dialog ${styles['dialog']}`}>
          <header className={styles['header']}>
            <Heading slot="title" level={2} className={`${styles['heading']} body-strong body-strong`}>Take</Heading>
            <IconButton icon={X} aria-label="Close" onPress={() => onClose()} />
          </header>
          {loadError !== null ? (
            <div className={styles['problem']} role="alert">
              <EmptyState icon={<TriangleAlert {...ICON} />} title="Couldn't load the take" subtitle={loadError} />
              <Button onPress={() => setAttempt((n) => n + 1)}>Retry</Button>
            </div>
          ) : (
            <div className={styles['problem']}>
              <EmptyState icon={<Loader {...ICON} />} title="Loading the take" />
            </div>
          )}
          </Dialog>
      )}
    </Modal>
  );
}
