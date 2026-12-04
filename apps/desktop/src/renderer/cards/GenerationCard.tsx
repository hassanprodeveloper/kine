// Generation card (13 §4, §7, §9): the status badge of a card's current take (a projection of its latest attempt, 04 §3),
// the poster, and the muted proxy preview on hover. A plain memoized component `GenerationCard {cardId}`, not a flow node.
// It reads its own fields with one shallow-compared selector, so one attempt update re-renders exactly this card (13 §10).
// Drawn as the design's video card, k-vcard (canvas-nodes.md "Video card", reference/canvas-node-spec.html, DL-48).
import { createPortal } from 'react-dom';
import { REPORT_ON_OPEN_KEY } from '../overlay/report-key';
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { getKine } from '../kine';
import { Icon, type IconKey } from '../shell/icons';
import { openOverlay, useKine, type KineState } from '../store';
import { subscribeTicker, tickerStore } from '../store/ticker';
import { Button, Progress, type BadgeTone } from '../ui';
import { useDismiss } from '../ui/useDismiss';
import { VideoCard, type VideoCardProps } from '../canvas/design/VideoCard';
import { chainWaitText, modelHealthText, clockLabel, pausedText, qualityOf, videoStateOf, waitingText } from './badge';
import { ShotModelRow, resolveDefaultModel, useDefaultVideoModels, usableVideoModels } from './ShotModel';
import { PreflightCheckOutputSchema, type CatalogModelsResult, type PreflightCheckOutput, type PreflightIssueDto } from '@kine/schema';
import { playerPool, type PlayerPool } from './player-pool';
import styles from './GenerationCard.module.css';

declare const __KINE_TEST_MODE__: boolean;

/** 13 §9: the proxy starts after the pointer has rested on the card this long. */
export const HOVER_DELAY_MS = 250;
const REASON_MAX = 80;

/** Everything a card shows, as primitives only: `useShallow` then keeps the old object while none of them changed. */
export interface CardView {
  projectId: string;
  /** Card kind; a `sheet` card previews its take as an image (Q-2-57), the others as a video poster. */
  kind: string;
  /** `look_id` of a sheet card (its Regenerate goes through `sheet.generate`). */
  lookId: string;
  /** The sheet card's look is locked: Regenerate is disabled (PL-34). */
  lookLocked?: boolean;
  takeId: string;
  /** Latest attempt of the current take; the take's own status when it has no attempt (imported takes, 04 §3). */
  state: string;
  attemptId: string;
  pauseReason: string;
  errorMessage: string;
  submittedAt: number | null;
  assetId: string;
  posterId: string;
  takeCount: number;
  selected: boolean;
  /** W24: the selected take is approved (`take.approved_at`), so the card is Approved, not Ready. */
  approved: boolean;
  /** Download percent (volatile `download.progress`), only while downloading; null when unknown. */
  pct: number | null;
  /** Kind of the current take (`draft`, `final`, `standard`); '' without a take. */
  takeKind: string;
  /** The card's Shots node is still `preparing` and the card has no take yet (the design's Preparing card). */
  preparing: boolean;
  /** Folder name of the shot this one is chained to ("SH03"); read only while the card is waiting. */
  prevShot: string;
  /** W23, C11: folder name of the previous shot a chained card waits for (not approved yet) while it has no take, else ''. */
  waitingOn: string;
  /** Id of the card's shot and its own `model_id` (DL-93); '' / null without a shot. */
  shotKey: string;
  shotModelId: string | null;
  /** V14-T11: the shot's model against the catalogue and the suggested replacement ('' when none). */
  modelHealth: 'ok' | 'deprecated' | 'removed';
  replacementModelId: string;
  /** V14-T01: ids of the shot's start/end keyframe cards ('' when none) and the shot's `stale_chain_at` marker. */
  startCard?: string;
  endCard?: string;
  staleChain?: boolean;
  /** Initials of the subjects whose looks the shot uses (`shot_look`, S4-T07), joined by `|`; '' when none. */
  avatars: string;
}

interface Entity {
  [k: string]: unknown;
}

const latestByTake = new WeakMap<object, Map<string, { id: string; number: number }>>();

/** The latest attempt of a take, by one `take_id` index per `attempts` map (rebuilt only when that map changes). */
export function latestAttemptId(attempts: Record<string, unknown> | undefined, takeId: string): string {
  if (attempts === undefined) return '';
  let index = latestByTake.get(attempts);
  if (index === undefined) {
    index = new Map();
    for (const [id, a] of Object.entries(attempts)) {
      const { take_id, number } = a as { take_id?: string; number?: number };
      if (take_id === undefined) continue;
      const cur = index.get(take_id);
      if (cur === undefined || (number ?? 0) >= cur.number) index.set(take_id, { id, number: number ?? 0 });
    }
    latestByTake.set(attempts, index);
  }
  return index.get(takeId)?.id ?? '';
}

const posterByParent = new WeakMap<object, Map<string, string>>();

/**
 * The derived poster asset of a video asset, by one index per `assets` map; '' until a poster is `ready`. A `pending` poster
 * row is announced first, but `app-media://` serves only ready assets (404 before), so only the ready event may re-key the img.
 */
export function posterAssetId(assets: Record<string, unknown> | undefined, parentId: string): string {
  if (assets === undefined || parentId === '') return '';
  let index = posterByParent.get(assets);
  if (index === undefined) {
    index = new Map();
    for (const [id, a] of Object.entries(assets)) {
      const { role, parent_asset_id, state } = a as { role?: string; parent_asset_id?: string | null; state?: string };
      if (role === 'poster' && state === 'ready' && typeof parent_asset_id === 'string') index.set(parent_asset_id, id);
    }
    posterByParent.set(assets, index);
  }
  return index.get(parentId) ?? '';
}

/** The folder name of the shot before this one in its scene when `chain_prev` is set, else ''. */
function prevShotOf(s: KineState, shotId: unknown, onlyUnapproved = false): string {
  const shots = s.entities['shots'] as Record<string, Entity> | undefined;
  const shot = typeof shotId === 'string' ? shots?.[shotId] : undefined;
  if (shots === undefined || shot === undefined || shot['chain_prev'] !== true) return '';
  let best: Entity | undefined;
  for (const other of Object.values(shots)) {
    if (other['scene_id'] !== shot['scene_id'] || typeof other['order_key'] !== 'string' || (other['order_key'] as string) >= (shot['order_key'] as string)) continue;
    if (best === undefined || (other['order_key'] as string) > (best['order_key'] as string)) best = other;
  }
  if (onlyUnapproved && best?.['status'] === 'approved') return '';
  return typeof best?.['folder_name'] === 'string' ? best['folder_name'] : '';
}

const looksByShot = new WeakMap<object, Map<string, string[]>>();

/** The initials of the subjects a shot uses (its `shot_look` rows, by subject id order), by one index per `shotLooks` map. */
function avatarsOf(s: KineState, shotId: unknown): string {
  const rows = s.entities['shotLooks'];
  if (rows === undefined || typeof shotId !== 'string') return '';
  let index = looksByShot.get(rows);
  if (index === undefined) {
    index = new Map();
    for (const row of Object.values(rows)) {
      const { shot_id, subject_id } = row as { shot_id?: string; subject_id?: string };
      if (shot_id === undefined || subject_id === undefined) continue;
      index.set(shot_id, [...(index.get(shot_id) ?? []), subject_id].sort());
    }
    looksByShot.set(rows, index);
  }
  const subjects = s.entities['subjects'] as Record<string, Entity> | undefined;
  return (index.get(shotId) ?? [])
    .map((id) => (typeof subjects?.[id]?.['name'] === 'string' ? (Array.from(subjects[id]!['name'] as string)[0] ?? '').toUpperCase() : ''))
    .filter((l) => l !== '')
    .join('|');
}

/** V14-T01: a shot video card's keyframe card ids and stale-chain flag; empty for other cards. */
function keyframeFields(s: KineState, card: Entity | undefined): Pick<CardView, 'startCard' | 'endCard' | 'staleChain'> {
  if (card?.['kind'] !== 'shot_video' || typeof card['shot_id'] !== 'string') return { startCard: '', endCard: '', staleChain: false };
  let startCard = '';
  let endCard = '';
  for (const [id, c] of Object.entries(s.entities['cards'] ?? {}) as [string, Entity][]) {
    if (c['shot_id'] !== card['shot_id']) continue;
    if (c['kind'] === 'keyframe_start') startCard = id;
    else if (c['kind'] === 'keyframe_end') endCard = id;
  }
  const stale = (s.entities['shots']?.[card['shot_id']] as Entity | undefined)?.['stale_chain_at'];
  return { startCard, endCard, staleChain: typeof stale === 'number' };
}

export function selectCardView(s: KineState, cardId: string): CardView {
  const card = s.entities['cards']?.[cardId] as Entity | undefined;
  const takeId = typeof card?.['current_take_id'] === 'string' ? card['current_take_id'] : '';
  const take = s.entities['takes']?.[takeId] as Entity | undefined;
  const attemptId = takeId === '' ? '' : latestAttemptId(s.entities['attempts'], takeId);
  const attempt = s.entities['attempts']?.[attemptId] as Entity | undefined;
  const state = (attempt?.['state'] ?? take?.['status'] ?? '') as string;
  const assetId = typeof take?.['output_asset_id'] === 'string' ? take['output_asset_id'] : '';
  const error = attempt?.['error'] as { message?: string } | null | undefined;
  let pct: number | null = null;
  if (state === 'downloading' && assetId !== '') {
    const p = s.progress[`download.progress:${assetId}`] as { bytesDone?: number; bytesTotal?: number | null } | undefined;
    if (p?.bytesTotal !== undefined && p.bytesTotal !== null && p.bytesTotal > 0 && p.bytesDone !== undefined) {
      pct = Math.min(100, Math.floor((p.bytesDone / p.bytesTotal) * 100));
    }
  }
  return {
    projectId: s.ui.projectId ?? '',
    kind: typeof card?.['kind'] === 'string' ? card['kind'] : '',
    lookId: typeof card?.['look_id'] === 'string' ? card['look_id'] : '',
    lookLocked: typeof card?.['look_id'] === 'string' && typeof (s.entities['looks']?.[card['look_id']] as Record<string, unknown> | undefined)?.['locked_at'] === 'number',
    takeId,
    state,
    attemptId,
    pauseReason: (attempt?.['pause_reason'] as string | null | undefined) ?? '',
    errorMessage: error?.message ?? '',
    submittedAt: (attempt?.['submitted_at'] as number | null | undefined) ?? null,
    assetId,
    posterId: posterAssetId(s.entities['assets'], assetId),
    takeCount: (card?.['take_count'] as number | undefined) ?? 0,
    selected: takeId !== '' && card?.['selected_take_id'] === takeId,
    approved: takeId !== '' && card?.['selected_take_id'] === takeId && typeof take?.['approved_at'] === 'number',
    pct,
    takeKind: typeof take?.['kind'] === 'string' ? take['kind'] : '',
    preparing: takeId === '' && typeof card?.['node_id'] === 'string' && (s.entities['nodes']?.[card['node_id']] as Entity | undefined)?.['state'] === 'preparing',
    waitingOn: takeId === '' && card?.['kind'] === 'shot_video' ? prevShotOf(s, card['shot_id'], true) : '',
    prevShot: state === 'waiting' ? prevShotOf(s, card?.['shot_id']) : '',
    avatars: avatarsOf(s, card?.['shot_id']),
    ...keyframeFields(s, card),
    shotKey: typeof card?.['shot_id'] === 'string' ? card['shot_id'] : '',
    modelHealth: ((): 'ok' | 'deprecated' | 'removed' => {
      const h = card?.['modelHealth'];
      return h === 'deprecated' || h === 'removed' ? h : 'ok';
    })(),
    replacementModelId: typeof card?.['replacementModelId'] === 'string' ? card['replacementModelId'] : '',
    shotModelId: ((): string | null => {
      const m = (s.entities['shots']?.[typeof card?.['shot_id'] === 'string' ? card['shot_id'] : ''] as Entity | undefined)?.['model_id'];
      return typeof m === 'string' && m !== '' ? m : null;
    })(),
  };
}

/** One keyframe slot as the strip shows it. */
export interface FrameSlot {
  /** '' when the keyframe card does not exist yet. */
  cardId: string;
  takeId: string;
  state: string;
  approved: boolean;
  /** Why the last keyframe take failed; absent or '' otherwise. */
  error?: string;
  /** The image of the frame's shown take; absent or '' until it has one. */
  assetId?: string;
}
const NO_SLOT: FrameSlot = { cardId: '', takeId: '', state: '', approved: false };
const BUSY_STATES = new Set(['waiting', 'submitting', 'submitted', 'generating', 'downloading']);

/** What a slot's button does: add the card and generate, generate again, or approve the ready take. */
export function slotAction(slot: FrameSlot): 'add' | 'generate' | 'approve' | 'none' {
  if (slot.cardId === '') return 'add';
  if (slot.approved) return 'none';
  if (slot.state === 'ready') return 'approve';
  return BUSY_STATES.has(slot.state) ? 'none' : 'generate';
}

/** The chip text of a slot: what clicking it does, or why it does nothing (DL-123). */
export function slotLabel(label: string, f: FrameSlot): string {
  const action = slotAction(f);
  const lower = label.toLowerCase();
  if (action === 'add' || action === 'generate') return `Generate ${lower}`;
  if (action === 'approve') return `Approve ${lower}`;
  return f.approved ? `${label} approved` : `${label} generating`;
}

export interface FrameChipsProps {
  projectId: string;
  /** H5: First/Last frame appear only when the model supports them. */
  supportsFirst: boolean;
  supportsLast: boolean;
  start: FrameSlot;
  end: FrameSlot;
  busy: boolean;
  onSlot(which: 'start' | 'end'): void;
}

/** DL-123: the start and end frames in the top-right of the shot video's poster well; a click adds, generates or approves. */
export function FrameChips(p: FrameChipsProps) {
  if (!p.supportsFirst && !p.supportsLast) return null;
  const chip = (which: 'start' | 'end', label: string, f: FrameSlot) => {
    const action = slotAction(f);
    const text = slotLabel(label, f);
    const ring = f.approved ? styles['frameApproved'] : action === 'approve' ? styles['frameReady'] : '';
    const image = f.assetId !== undefined && f.assetId !== '';
    return (
      <button
        key={which}
        type="button"
        className={`${styles['frame']} ${ring}`}
        aria-label={text}
        title={text}
        disabled={p.busy || action === 'none'}
        data-testid={`frame-${which}`}
        onClick={(e) => {
          e.stopPropagation();
          p.onSlot(which);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        {image ? <img className={styles['frameImg']} src={imageUrl(p.projectId, f.assetId ?? '')} alt="" draggable={false} /> : null}
        {BUSY_STATES.has(f.state) ? <Icon name="loader" size={10} className={`k-spin ${styles['frameGlyph']}`} /> : image ? null : <Icon name="plus" size={10} className={styles['frameGlyph']} />}
      </button>
    );
  };
  return (
    <span className={`${styles['frames']} nodrag`} data-testid="frame-chips">
      {p.supportsFirst ? chip('start', 'Start frame', p.start) : null}
      {p.supportsLast ? chip('end', 'End frame', p.end) : null}
    </span>
  );
}

export interface FrameStripProps {
  supportsFirst: boolean;
  supportsLast: boolean;
  start: FrameSlot;
  end: FrameSlot;
  staleChain: boolean;
  busy: boolean;
  /** Why the last slot command was refused; absent or null when it was not. */
  error?: string | null;
  onRegenerate(): void;
  onDismiss(): void;
}

/** Under the shot video card: why a frame failed and the stale-chain warning (A-V14-T01-2); the slots are chips in the poster (DL-123). */
export function FrameStrip(p: FrameStripProps) {
  const failure = (label: string, f: FrameSlot, on: boolean): string | null => (on && f.state === 'failed' && f.error ? `${label} failed: ${f.error}` : null);
  const errors = [p.error ?? null, failure('Start frame', p.start, p.supportsFirst), failure('End frame', p.end, p.supportsLast)].filter((e): e is string => e !== null && e !== '');
  if (errors.length === 0 && !p.staleChain) return null;
  return (
    <div className={`${styles['actions']} nodrag`} data-testid="frame-strip">
      {errors.map((e) => (
        <span key={e} className={`caption ${styles['error']}`} data-testid="frame-error" title={e}>
          {oneLine(e)}
        </span>
      ))}
      {p.staleChain ? (
        <>
          <span className={`caption ${styles['warn']}`} data-testid="stale-chain">
            The previous shot changed
          </span>
          <Button className="k-btn--sm" disabled={p.busy} onClick={p.onRegenerate}>
            Regenerate
          </Button>
          <Button className="k-btn--sm" variant="ghost" disabled={p.busy} onClick={p.onDismiss}>
            Dismiss
          </Button>
        </>
      ) : null}
    </div>
  );
}

const slotOf = (s: KineState, cardId: string): FrameSlot => {
  if (cardId === '') return NO_SLOT;
  const v = selectCardView(s, cardId);
  return { cardId, takeId: v.takeId, state: v.state, approved: v.approved, error: v.errorMessage, assetId: v.assetId };
};

/** V17-T16 (C-06): the debounce after the last saved change of the shot before the rule pre-flight runs again (class B, one constant). */
export const PREFLIGHT_DEBOUNCE_MS = 300;

/** The first `block` issue's message, or null when nothing blocks. */
export const blockingMessage = (issues: readonly PreflightIssueDto[]): string | null => issues.find((i) => i.severity === 'block')?.message ?? null;

/**
 * Runs `run` once now and once, `PREFLIGHT_DEBOUNCE_MS` after the last `change()`. A failed or stale query shows nothing and never blocks.
 * `stop()` cancels the timer and drops any answer still in flight.
 */
export function createPreflightRunner(run: () => Promise<readonly PreflightIssueDto[]>, show: (issues: readonly PreflightIssueDto[]) => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let seq = 0;
  const go = (): void => {
    const mine = ++seq;
    run().then((r) => void (mine === seq && show(r)), () => void (mine === seq && show([])));
  };
  return {
    start: go,
    change(): void {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        go();
      }, PREFLIGHT_DEBOUNCE_MS);
    },
    stop(): void {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      seq++;
    },
  };
}

/** `shot.preflight` for one shot: on mount and after each saved change of the shot (the `shot.upserted` patch). */
function useShotPreflight(shotKey: string, projectId: string, enabled: boolean): readonly PreflightIssueDto[] {
  const key = useKine((s) => JSON.stringify(s.entities['shots']?.[shotKey] ?? null));
  const [issues, setIssues] = useState<readonly PreflightIssueDto[]>([]);
  const first = useRef(true);
  const runner = useRef<ReturnType<typeof createPreflightRunner> | null>(null);
  useEffect(() => {
    if (!enabled || shotKey === '') return;
    const r = createPreflightRunner(
      async () => ((await getKine().command('shot.preflight', { shotId: shotKey }, `project:${projectId}`)) as { issues: PreflightIssueDto[] }).issues,
      setIssues,
    );
    runner.current = r;
    first.current = true;
    r.start();
    return () => {
      r.stop();
      runner.current = null;
    };
  }, [shotKey, projectId, enabled]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    runner.current?.change();
  }, [key]);
  return issues;
}

/** The pre-flight findings under the form: block = the form's error line, warn = the card's warning line. */
export function PreflightLines({ issues }: { issues: readonly PreflightIssueDto[] }) {
  if (issues.length === 0) return null;
  return (
    <div className="nodrag" data-testid="preflight-issues">
      {issues.map((i, n) =>
        i.severity === 'block' ? (
          <div key={n} className="k-field k-field--error" data-testid="preflight-block">
            <span className="k-field__help" role="alert">
              {i.message}
            </span>
          </div>
        ) : (
          <div key={n} className="caption k-vcard__warn" data-testid="preflight-warn">
            {i.message}
          </div>
        ),
      )}
    </div>
  );
}

export interface CheckViewProps {
  busy: boolean;
  result: PreflightCheckOutput | null;
  error: string | null;
  onCheck(): void;
}

/** V14-T10 (DL-10, DL-50): the Claude pre-flight. Runs only when pressed; the issues are advice and never block Generate. */
export function CheckView({ busy, result, error, onCheck }: CheckViewProps) {
  return (
    <div className="nodrag" data-testid="shot-check">
      <div className={styles['actions']}>
        <Button className="k-btn--sm" variant="secondary" disabled={busy} onClick={onCheck}>
          {busy ? 'Checking…' : 'Check'}
        </Button>
      </div>
      {error !== null ? (
        <div className={`caption ${styles['error']}`} role="alert">
          {error}
        </div>
      ) : null}
      {result !== null && result.issues.length === 0 ? (
        <span className="caption" data-testid="check-clear">
          No problems found
        </span>
      ) : null}
      {result !== null && result.issues.length > 0 ? (
        <ul data-testid="check-issues">
          {result.issues.map((i, n) => (
            <li key={n} className={`caption ${styles['warn']}`} data-testid="check-issue">
              {`${i.severity} · ${i.type.replace('_', ' ')}${i.field !== undefined ? ` (${i.field})` : ''}: ${i.note}`}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ShotCheck({ shotKey, projectId }: { shotKey: string; projectId: string }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PreflightCheckOutput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const check = (): void => {
    const stream = `project:${projectId}` as const;
    setBusy(true);
    setError(null);
    getKine()
      .command('shot.check', { shotId: shotKey }, stream)
      .then((res) => getKine().query('llm.runResult', { runId: (res as { runId: string }).runId }, stream))
      .then((raw) => {
        const parsed = PreflightCheckOutputSchema.safeParse(raw);
        if (!parsed.success) throw new Error('The check returned nothing readable');
        setResult(parsed.data);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  return <CheckView busy={busy} result={result} error={error} onCheck={check} />;
}

/** The frame chips (poster well) and the strip under the card, wired to the store and the bridge; both null for any card but a shot video card. */
function useShotFrames(v: CardView, cardId: string, stream: `project:${string}`, enabled: boolean): { chips: ReactNode; strip: ReactNode } {
  const start = useKine(useShallow((s: KineState) => slotOf(s, v.startCard ?? '')));
  const end = useKine(useShallow((s: KineState) => slotOf(s, v.endCard ?? '')));
  const defaults = useDefaultVideoModels();
  const [catalog, setCatalog] = useState<CatalogModelsResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const on = enabled && v.kind === 'shot_video' && v.shotKey !== '';
  useEffect(() => {
    if (!on) return;
    let live = true;
    getKine().query('catalog.models', {}, 'app').then((r) => void (live && setCatalog(r))).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [on]);
  if (!on || catalog === null) return { chips: null, strip: null };
  const id = v.shotModelId ?? resolveDefaultModel(usableVideoModels(catalog), defaults.film, defaults.app)?.id;
  const frames = catalog.models.find((m) => m.id === id)?.capabilities.frames;
  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };
  const onSlot = (which: 'start' | 'end'): void => {
    const f = which === 'start' ? start : end;
    const action = slotAction(f);
    if (action === 'approve') run(() => getKine().command('take.approve', { takeId: f.takeId }, stream));
    else if (action === 'generate') run(() => getKine().command('card.generate', { cardId: f.cardId }, stream));
    else if (action === 'add') {
      run(async () => {
        const made = (await getKine().command('card.createKeyframe', { shotId: v.shotKey, which }, stream)) as { cardId: string };
        await getKine().command('card.generate', { cardId: made.cardId }, stream);
      });
    }
  };
  const supportsFirst = frames?.first === true;
  const supportsLast = frames?.last === true;
  return {
    chips: <FrameChips projectId={v.projectId} supportsFirst={supportsFirst} supportsLast={supportsLast} start={start} end={end} busy={busy} onSlot={onSlot} />,
    strip: (
      <FrameStrip
        supportsFirst={supportsFirst}
        supportsLast={supportsLast}
        start={start}
        end={end}
        staleChain={v.staleChain === true}
        busy={busy}
        error={error}
        onRegenerate={() => run(() => getKine().command('card.generate', { cardId }, stream))}
        onDismiss={() => run(() => getKine().command('shot.dismissStaleChain', { shotId: v.shotKey }, stream))}
      />
    ),
  };
}

const PAUSE_TEXT: Record<string, string> = {
  offline: 'Waiting for connection',
  provider_paused: 'Provider paused',
  disk_full: 'Disk full',
  blocked_chain: 'Blocked by the previous shot',
  limiter: 'Waiting for slot',
};

/** reference/canvas-node-spec.html, unknown card: the warning line under the shot id. */
const UNKNOWN_TEXT = 'Submit not confirmed. Check status.';

const oneLine = (text: string): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > REASON_MAX ? `${t.slice(0, REASON_MAX - 1)}…` : t;
};

/** Where a state's extra line sits on the k-vcard: centred in the poster, the warning line, or the error line. */
export interface CardNote {
  at: 'poster' | 'warn' | 'err';
  text: string;
}

export interface BadgeSpec {
  /** StatusBadge tone; the ui tone `accent` is the design's brand tone (StatusBadge.md). */
  tone: BadgeTone;
  /** The badge word. */
  text: string;
  /** SCREEN-MAP icon in the badge; null draws a `k-dot` (a state with no design glyph). */
  icon: IconKey | null;
  /** The `k-vcard--<state>` modifier the reference carries; null for a state the design does not draw. */
  modifier: string | null;
  /** Generating: the shared ticker's mm:ss sits in the poster. */
  elapsed: boolean;
  /** Generating: the loader turns with `k-spin` (M3); it replaced the removed pulse keyframe. */
  spin: boolean;
  action: 'retry' | 'regenerate' | 'resolve' | null;
  failed: boolean;
  note: CardNote | null;
}

/** The 13 §4 badge table, in the design's words: attempt state -> word, tone, icon, card modifier, extra line, action. */
export function badgeFor(v: Pick<CardView, 'state' | 'pauseReason' | 'errorMessage' | 'pct' | 'selected' | 'takeCount'>): BadgeSpec {
  const base = { elapsed: false, spin: false, action: null, failed: false, note: null } as const;
  switch (v.state) {
    case 'waiting': {
      const why = v.pauseReason === 'blocked_chain' || v.pauseReason === 'limiter' ? PAUSE_TEXT[v.pauseReason] : undefined;
      return { ...base, tone: 'neutral', text: 'Waiting', icon: 'clock', modifier: 'waiting', note: why === undefined ? null : { at: 'poster', text: why } };
    }
    case 'paused': {
      const why = PAUSE_TEXT[v.pauseReason];
      return { ...base, tone: 'warning', text: 'Paused', icon: 'pause', modifier: 'paused', note: why === undefined ? null : { at: 'warn', text: why } };
    }
    case 'submitting':
      return { ...base, tone: 'accent', text: 'Submitting', icon: 'loader', modifier: 'submitting', note: { at: 'poster', text: 'Sending to provider' } };
    case 'unknown':
      return { ...base, tone: 'warning', text: 'Unknown', icon: 'info', modifier: 'unknown', action: 'resolve', note: { at: 'warn', text: UNKNOWN_TEXT } };
    case 'generating':
      return { ...base, tone: 'accent', text: 'Generating', icon: 'loader', modifier: 'generating', elapsed: true, spin: true };
    case 'downloading':
      return { ...base, tone: 'accent', text: 'Downloading', icon: 'download', modifier: 'downloading' };
    case 'ready':
      return { ...base, tone: 'success', text: `Ready${v.selected ? ' ★' : ''}`, icon: 'check', modifier: 'ready' };
    case 'failed':
      return {
        ...base,
        tone: 'danger',
        text: 'Failed',
        icon: 'alert',
        modifier: 'failed',
        action: 'retry',
        failed: true,
        note: v.errorMessage === '' ? null : { at: 'err', text: oneLine(v.errorMessage) },
      };
    case 'cancelled':
      return { ...base, tone: 'neutral', text: 'Cancelled', icon: null, modifier: null, action: 'regenerate' };
    case 'lost':
      return { ...base, tone: 'neutral', text: 'Lost', icon: null, modifier: null, action: 'regenerate' };
    default:
      return { ...base, tone: 'neutral', text: 'Not generated', icon: 'plus', modifier: 'empty' };
  }
}

/** The take-count pill, "1 take" / "3 takes" (canvas-node-spec.html). */
export const takesLabel = (n: number): string => `${n} ${n === 1 ? 'take' : 'takes'}`;

/** States whose poster carries the duration and take-count pills (canvas-node-spec.html). */
const WITH_PILLS: ReadonlySet<string> = new Set(['generating', 'downloading', 'ready', 'paused', 'failed']);
/** The design shows the two-line prompt on these cards, and the quality label on these; the others show a message or none. */
const SHOWS_PROMPT: ReadonlySet<string> = new Set(['empty', 'waiting', 'submitting', 'generating', 'downloading', 'ready', 'approved']);
const SHOWS_QUALITY: ReadonlySet<string> = new Set(['waiting', 'submitting', 'generating', 'downloading', 'ready', 'approved', 'paused']);
/** The cards whose poster well holds the take's image (canvas-node-spec.html). */
const POSTER_STATES: ReadonlySet<string> = new Set(['ready', 'approved', 'paused', 'failed']);
/** States with the progress bar under the poster; indeterminate while the total is unknown (ProgressBar.md). */
const WITH_PROGRESS: ReadonlySet<string> = new Set(['submitting', 'generating', 'downloading']);
const BADGE_TONE: Record<BadgeTone, string> = {
  neutral: 'k-badge',
  accent: 'k-badge k-badge--brand',
  success: 'k-badge k-badge--success',
  warning: 'k-badge k-badge--warning',
  danger: 'k-badge k-badge--danger',
};
/** Elapsed time and download percent in the poster: the reference's 500-weight 13/16 mono has no exact type class (D3). */
const POSTER_MONO = { font: '500 13px/16px var(--font-mono)', color: 'var(--text-secondary)' } as const; // kine-allow: ref canvas-node-spec.html

/** Attempt state -> badge tone (13 §14.2). */
export const toneForAttempt = (state: string | undefined): BadgeTone => badgeFor({ state: state ?? '', pauseReason: '', errorMessage: '', pct: null, selected: false, takeCount: 0 }).tone;

/** `mm:ss` (minutes keep counting past 59). */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

const subscribeTick = (notify: () => void): (() => void) => subscribeTicker(() => notify());
const readTick = (): number => tickerStore.getState().now;

/** The generating card: re-renders each second (the shared ticker) and only while it is generating (13 §7). */
function GeneratingCard({ since, ...p }: VideoCardProps & { since: number | null }) {
  const now = useSyncExternalStore(subscribeTick, readTick);
  return <VideoCard {...p} elapsed={clockLabel(since === null ? 0 : now - since)} />;
}

/** The only part of a card that re-renders each second, and it exists only while the card is generating (13 §7). */
function Elapsed({ since }: { since: number | null }) {
  const now = useSyncExternalStore(subscribeTick, readTick);
  return <>{formatElapsed(since === null ? 0 : now - since)}</>;
}

/** The card's StatusBadge (k-badge, 12px icon as the canvas references draw it; a k-dot when the state has no glyph). */
export function StateBadge({ badge }: { badge: Pick<BadgeSpec, 'tone' | 'icon' | 'spin' | 'text'> }) {
  return (
    <span className={BADGE_TONE[badge.tone]} data-testid="card-badge">
      {badge.icon === null ? <span className="k-dot" aria-hidden="true" /> : <Icon name={badge.icon} size={12} className={badge.spin ? 'k-spin' : undefined} />}
      {badge.text}
    </span>
  );
}

/**
 * The media resolver hook (S2-T11a, PLAN §3 rule 8): the live fixture installs one, because headless Chromium cannot load
 * `app-media://`. `imageUrl` and the poster variant of `mediaUrl` both consult it; `null` (or no hook) keeps today's URL.
 * Only `R/fixtures/` calls the setter (a grep check in the S2-T11a acceptance); release builds never mount the fixture.
 */
export type MediaResolver = (projectId: string, assetId: string, kind: 'image' | 'poster') => string | null;
let mediaResolver: MediaResolver | null = null;
export function setMediaResolver(next: MediaResolver | null): void {
  mediaResolver = next;
}

export const mediaUrl = (projectId: string, assetId: string, variant: 'poster' | 'proxy'): string =>
  (variant === 'poster' ? mediaResolver?.(projectId, assetId, 'poster') : null) ?? `app-media://p/${projectId}/${assetId}?v=${variant}`;
/** A sheet take is an image: no `?v=`, the engine picks the variant by kind (Q-1-92, Q-2-57). */
export const imageUrl = (projectId: string, assetId: string): string => mediaResolver?.(projectId, assetId, 'image') ?? `app-media://p/${projectId}/${assetId}`;

export interface GenerationCardProps {
  cardId: string;
  /** Shot id row, "SH01" (the shot's folder name); absent on a sheet card. */
  shotId?: string;
  /** The stored shot prompt for the two-line prompt row; absent on a sheet card. */
  prompt?: string;
  /** Stored shot duration in seconds for the duration pill. */
  durationSec?: number;
  /** The flow node is selected on the canvas (`k-vcard--selected`). */
  canvasSelected?: boolean;
  /** C7 level of detail from the flow node (`useLowDetail`): no poster image, video, play glyph or pills. */
  lod?: boolean;
}

/** What the card's component hands the props builder: its own state and the handlers it wires to the controls. */
export interface VideoCardCtx {
  shotId?: string | undefined;
  prompt?: string | undefined;
  durationSec?: number | undefined;
  canvasSelected: boolean;
  lod: boolean;
  /** The hover proxy is up. */
  playing: boolean;
  /** The poster key whose image failed to load. */
  brokenPoster: string | null;
  /** The unknown card's inline confirm is open. */
  confirming: boolean;
  busy: boolean;
  error: string | null;
  /** The Generate error was `model_unavailable` (DL-93): the warning row replaces the plain error line. */
  modelUnavailable: boolean;
  /** V17-T16: the rule pre-flight findings of the shot (empty until known). */
  preflight?: readonly PreflightIssueDto[];
  act(): void;
  generate(): void;
  resolve(action: 'resubmit' | 'abandon'): void;
  openConfirm(): void;
  cancelConfirm(): void;
  onPosterBroken(key: string): void;
}

/**
 * The props of the design's video card for a live shot card (S2-T15), or null when the design draws no such state (a sheet
 * card, `cancelled`, `lost`). Only the props the design's entry for that state carries are set; the root's test hooks and
 * pointer handlers are added by the component.
 */
export function videoCardProps(v: CardView, o: VideoCardCtx): VideoCardProps | null {
  const base = v.kind === 'shot_video' ? videoStateOf(v.state, v.preparing) : null;
  if (base === null) return null;
  // W23, C11: a chained card with no take waits for the previous shot; Generate stays unavailable until it is approved.
  const chainWait = base === 'empty' && v.waitingOn !== '';
  const state = chainWait ? 'waiting' : base === 'ready' && v.approved ? 'approved' : base;
  const p: VideoCardProps = { state, shotId: o.shotId ?? '' };
  if (o.prompt !== undefined && SHOWS_PROMPT.has(state)) p.prompt = o.prompt;
  // The reference avatars of the shot's locked looks (W2); the preparing card draws none (canvas-node-spec.html).
  if (v.avatars !== '' && state !== 'preparing') p.avatars = v.avatars.split('|');
  const quality = qualityOf(v.takeKind);
  if (quality !== undefined && SHOWS_QUALITY.has(state)) p.quality = quality;
  if (state === 'waiting') {
    const why = chainWait ? chainWaitText(v.waitingOn) : waitingText(v.pauseReason, v.prevShot);
    if (why !== undefined) p.waitingFor = why;
    if (chainWait) p.showGenerate = true;
  }
  if (state === 'downloading' && v.pct !== null) p.progress = v.pct;
  if (WITH_PILLS.has(v.state)) {
    if (o.durationSec !== undefined) p.duration = `${o.durationSec} s`;
    if (v.takeCount > 0) p.takes = takesLabel(v.takeCount);
  }
  if (state === 'paused') {
    const why = pausedText(v.pauseReason);
    if (why !== undefined) p.message = why;
  } else if (state === 'failed') {
    if (v.errorMessage !== '') p.message = oneLine(v.errorMessage);
  } else if (state === 'unknown') p.message = UNKNOWN_TEXT;
  const posterKey = `${v.assetId}:${v.posterId}`;
  if (!o.lod && POSTER_STATES.has(state) && v.assetId !== '' && o.brokenPoster !== posterKey) {
    p.posterSrc = mediaUrl(v.projectId, v.assetId, 'poster');
    p.posterKey = posterKey;
    p.onPosterError = () => o.onPosterBroken(posterKey);
  }
  if (o.playing) p.proxySrc = mediaUrl(v.projectId, v.assetId, 'proxy');
  if (o.canvasSelected) p.selected = true;
  if (o.lod) p.lod = true;
  const blocked = blockingMessage(o.preflight ?? []);
  if (state === 'empty') {
    // A block issue swaps the design's Generate for a disabled one in the footer (its tooltip is the message).
    p.showGenerate = blocked === null;
    p.onGenerate = o.generate;
  }
  if (state === 'failed') {
    p.retryControl = (
      <button className="k-iconbtn" type="button" aria-label="Retry" disabled={o.busy} onClick={o.act}>
        <Icon name="refresh" size={15} />
      </button>
    );
  } else if (state === 'unknown' && !o.confirming) {
    // The drawn glyph is the unknown card's single control; it only opens the confirm (H14, Q18).
    p.retryControl = (
      <button className="k-iconbtn" type="button" aria-label="Resubmit" disabled={o.busy} onClick={o.openConfirm}>
        <Icon name="refresh" size={15} />
      </button>
    );
  }
  p.footer = (
    <>
      {state === 'unknown' && o.confirming ? (
        <div className="nodrag" data-testid="confirm-resubmit">
          <span className="caption k-vcard__warn">This may charge twice</span>
          <div className={styles['actions']}>
            <Button className="k-btn--sm" variant="primary" disabled={o.busy} onClick={() => o.resolve('resubmit')}>
              Confirm
            </Button>
            <Button className="k-btn--sm" variant="ghost" disabled={o.busy} onClick={() => o.resolve('abandon')}>
              Abandon
            </Button>
            <Button className="k-btn--sm" variant="ghost" onClick={o.cancelConfirm}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
      {v.kind === 'shot_video' && !o.lod && v.shotKey !== '' && MODEL_CHIP_STATES.has(state) ? (
        <ShotModelRow shotKey={v.shotKey} projectId={v.projectId} modelId={v.shotModelId} unavailable={o.modelUnavailable ? o.error : null} disabled={o.busy} />
      ) : null}
      {v.kind === 'shot_video' && !o.lod && v.shotKey !== '' && v.modelHealth !== 'ok' ? <ModelHealthRow v={v} disabled={o.busy} /> : null}
      {v.kind === 'shot_video' && !o.lod && v.shotKey !== '' && MODEL_CHIP_STATES.has(state) ? <ShotCheck shotKey={v.shotKey} projectId={v.projectId} /> : null}
      {v.kind === 'shot_video' && !o.lod && v.shotKey !== '' && MODEL_CHIP_STATES.has(state) ? <PreflightLines issues={o.preflight ?? []} /> : null}
      {state === 'empty' && blocked !== null ? (
        <div className={styles['actions']}>
          <Button className="k-btn--sm" disabled title={blocked} data-testid="generate-blocked">
            Generate
          </Button>
        </div>
      ) : null}
      {o.error !== null && !(o.modelUnavailable && MODEL_CHIP_STATES.has(state)) ? (
        <div className={`caption ${styles['error']}`} role="alert">
          {o.error}
        </div>
      ) : null}
    </>
  );
  return p;
}

/** V14-T11: switch the card's shot to the suggested replacement model. */
export const applyReplacement = (v: Pick<CardView, 'shotKey' | 'projectId' | 'replacementModelId'>): Promise<unknown> =>
  getKine().command('shot.update', { shotId: v.shotKey, modelId: v.replacementModelId }, `project:${v.projectId}`);

/** V14-T11: the "Model deprecated" / "Model removed" flag with the "Use <model>" action (`shot.update {modelId}`). */
export function ModelHealthRow({ v, disabled }: { v: CardView; disabled: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const use = (): void => {
    setError(null);
    applyReplacement(v)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };
  return (
    <div className="nodrag" data-testid="model-health" role="alert">
      <span className="caption k-vcard__warn">{error ?? modelHealthText(v.modelHealth)}</span>
      {v.replacementModelId !== '' ? (
        <div className={styles['actions']}>
          <Button className="k-btn--sm" variant="secondary" disabled={disabled} onClick={use}>
            Use {v.replacementModelId}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The video-card states where the shot's model still decides the next generation (A-93). */
const MODEL_CHIP_STATES: ReadonlySet<string> = new Set(['empty', 'waiting', 'failed']);

export interface HoverProxy {
  cardId: string;
  /** The pointer is on the card: after the rest delay the proxy starts, if the card is playable. */
  enter(playable: boolean): void;
  /** The pointer left, or the card stopped being playable: the proxy stops and its pool slot is released. */
  leave(): void;
}

/** The hover proxy of one card (13 §9): a timer and a slot in the shared pool (H10), apart from React so it is testable. */
export function createHoverProxy(cardId: string, setPlaying: (on: boolean) => void, pool: PlayerPool = playerPool): HoverProxy {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let playing = false;
  return {
    cardId,
    enter(playable) {
      if (!playable || timer !== null || playing) return;
      timer = setTimeout(() => {
        timer = null;
        pool.acquire(cardId, () => {
          playing = false;
          setPlaying(false);
        });
        playing = true;
        setPlaying(true);
      }, HOVER_DELAY_MS);
    },
    leave() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      pool.release(cardId);
      playing = false;
      setPlaying(false);
    },
  };
}

/** The commands a shot card sends, by what the user pressed (H14: only `resubmit` after the confirm, never from the glyph). */
export function sendCardCommand(v: Pick<CardView, 'projectId' | 'attemptId'>, cardId: string, what: 'retry' | 'generate' | 'resubmit' | 'abandon' | 'check'): Promise<unknown> {
  const stream = `project:${v.projectId}` as const;
  const kine = getKine();
  if (what === 'retry') return kine.command('attempt.retry', { attemptId: v.attemptId, asIs: true }, stream);
  if (what === 'generate') return kine.command('card.generate', { cardId }, stream);
  return kine.command('attempt.confirmUnknown', { attemptId: v.attemptId, action: what }, stream);
}

/** V14-T06: the engine opens the file dialog; the picked MOV/MP4 becomes an imported take of this card (A-V14-T06-1). */
export const importTake = (v: Pick<CardView, 'projectId'>, cardId: string): Promise<unknown> =>
  getKine().command('media.import', { kind: 'video', role: 'take', target: { cardId } }, `project:${v.projectId}`);

/** V14-T06: the picked image becomes a reference of the card's shot. */
export const importReference = (v: Pick<CardView, 'projectId'>, shotId: string): Promise<unknown> =>
  getKine().command('media.import', { kind: 'image', role: 'reference', target: { shotId } }, `project:${v.projectId}`);

/** V14-T06: the import entries of a shot video card's menu; the file dialog is opened by the engine. */
export function ImportMenuItems({ v, cardId, shotId, autoFocus, close, run }: { v: Pick<CardView, 'projectId' | 'kind'>; cardId: string; shotId?: string | undefined; autoFocus: boolean; close: () => void; run: (work: () => Promise<unknown>) => void }) {
  if (v.kind !== 'shot_video') return null;
  return (
    <>
      <button className="k-menu__item" type="button" role="menuitem" autoFocus={autoFocus} onClick={() => { close(); run(() => importTake(v, cardId)); }}>
        <span>Import video as take</span>
      </button>
      {shotId !== undefined ? (
        <button className="k-menu__item" type="button" role="menuitem" onClick={() => { close(); run(() => importReference(v, shotId)); }}>
          <span>Import reference image</span>
        </button>
      ) : null}
    </>
  );
}

/** V13-T09 (Q-V13-8): Resubmit on an unknown card checks the provider first; only a non-match goes on to the DL-29 confirm. */
export async function checkThenConfirm(v: Pick<CardView, 'projectId' | 'attemptId'>, cardId: string, openConfirm: () => void): Promise<void> {
  const r = (await sendCardCommand(v, cardId, 'check')) as { result?: string } | null;
  if (r?.result !== 'matched') openConfirm();
}

export const GenerationCard = memo(function GenerationCard({ cardId, shotId, prompt, durationSec, canvasSelected = false, lod = false }: GenerationCardProps) {
  const v = useKine(useShallow((s: KineState) => selectCardView(s, cardId)));
  const badge = badgeFor(v);

  useEffect(() => {
    // Render counter for the e2e re-render budget (13 §10); compiled out of release builds.
    if (typeof __KINE_TEST_MODE__ !== 'undefined' && __KINE_TEST_MODE__) {
      const w = globalThis as { __kineRenders?: Record<string, number> };
      const counts = (w.__kineRenders ??= {});
      counts[cardId] = (counts[cardId] ?? 0) + 1;
    }
  });

  const [playing, setPlaying] = useState(false);
  const [brokenPoster, setBrokenPoster] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismiss(menuRef, menu !== null, () => setMenu(null));
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const live = useRef(true);
  const hover = useRef<HoverProxy | null>(null);
  if (hover.current === null || hover.current.cardId !== cardId) hover.current = createHoverProxy(cardId, setPlaying);
  const stop = useCallback(() => hover.current?.leave(), []);
  useEffect(() => {
    const h = hover.current;
    return () => {
      live.current = false;
      h?.leave();
    };
  }, [cardId]);

  const isSheet = v.kind === 'sheet';
  const playable = !isSheet && !lod && v.state === 'ready' && v.assetId !== '';
  // A card that stops being playable (new take, retry) drops its player.
  useEffect(() => {
    if (!playable) stop();
  }, [playable, stop]);

  // Also run on a move inside the card: a pointer that was already resting here when the card became ready (it was not
  // playable at its enter) still counts as hovering. Idempotent while a timer runs or the player is up.
  const onEnter = (): void => hover.current?.enter(playable);

  // Retry, Regenerate and the Needs-check controls are buttons: their clicks and keys never open the overlay.
  const inButton = (t: EventTarget): boolean => t instanceof Element && t.closest('button') !== null;
  const open = (): void => {
    if (v.takeId !== '' && !isSheet) openOverlay(v.takeId); // the detail overlay plays video takes
  };
  // DL-99: "Report issue" opens the take's overlay with its report panel open (the overlay reads the key on mount).
  const reportIssue = (): void => {
    setMenu(null);
    (globalThis as Record<string, unknown>)[REPORT_ON_OPEN_KEY] = v.takeId;
    openOverlay(v.takeId);
  };
  const canReport = v.state === 'ready' && v.takeId !== '' && !isSheet;
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Enter' && e.target === e.currentTarget && !inButton(e.target)) open();
  };

  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    setErrorCode(null);
    work()
      .catch((err: unknown) => {
        if (live.current) {
          setError(err instanceof Error ? err.message : String(err));
          setErrorCode((err as { code?: unknown } | null)?.code === 'model_unavailable' ? 'model_unavailable' : null);
        }
      })
      .finally(() => {
        if (live.current) setBusy(false);
      });
  };
  const stream = `project:${v.projectId}` as const;
  const act = (): void => {
    if (badge.action === 'retry') run(() => sendCardCommand(v, cardId, 'retry'));
    else if (badge.action === 'regenerate') {
      // `card.generate` rejects sheet cards (Q-2-45): their takes come from `sheet.generate`.
      if (isSheet) run(() => getKine().command('sheet.generate', { lookId: v.lookId }, stream));
      else run(() => getKine().command('card.generate', { cardId }, stream));
    }
  };
  // Q-1-120: Needs check offers Resubmit (after an inline confirm, DL-29: it may bill twice) and Abandon.
  const resolve = (action: 'resubmit' | 'abandon'): void => {
    setConfirming(false);
    run(() => sendCardCommand(v, cardId, action));
  };
  // A new state (the attempt moved on) closes the confirm step.
  useEffect(() => setConfirming(false), [v.state, v.attemptId]);

  const generate = (): void => {
    if (!busy) run(() => sendCardCommand(v, cardId, 'generate'));
  };

  const posterKey = `${v.assetId}:${v.posterId}`;
  // The design's video card (S2-T15, canvas-node-spec.html "Video card: every state") for every shot card in a drawn state.
  const preflight = useShotPreflight(v.shotKey, v.projectId, v.kind === 'shot_video' && !lod);
  const frames = useShotFrames(v, cardId, stream, !lod);
  const p = videoCardProps(v, {
    preflight,
    shotId,
    prompt,
    durationSec,
    canvasSelected,
    lod,
    playing,
    brokenPoster,
    confirming,
    busy,
    error,
    modelUnavailable: errorCode === 'model_unavailable',
    act,
    generate,
    resolve,
    openConfirm: () => run(() => checkThenConfirm(v, cardId, () => setConfirming(true))),
    cancelConfirm: () => setConfirming(false),
    onPosterBroken: setBrokenPoster,
  });
  if (p !== null) {
    p.posterOverlay = frames.chips;
    p.rootProps = {
      'data-testid': 'generation-card',
      'data-card-id': cardId,
      'data-state': v.state === '' ? 'none' : v.state,
      tabIndex: 0,
      role: 'group',
      'aria-label': 'Shot video',
      onMouseEnter: onEnter,
      onMouseMove: onEnter,
      onMouseLeave: stop,
      onDoubleClick: (e) => void (!inButton(e.target) && open()),
      onContextMenu: (e) => {
        if (!canReport && v.kind !== 'shot_video') return;
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      },
      onKeyDown,
    };
    return (
      <>
        {v.state === 'generating' ? <GeneratingCard since={v.submittedAt} {...p} /> : <VideoCard {...p} />}
        {frames.strip}
        {menu !== null
          ? createPortal(
          <div ref={menuRef} className={`k-menu ${styles['cardMenu']}`} role="menu" aria-label="Card menu" style={{ '--menu-x': `${menu.x}px`, '--menu-y': `${menu.y}px` } as CSSProperties} onMouseLeave={() => setMenu(null)}>
            {canReport ? (
              <button className="k-menu__item" type="button" role="menuitem" autoFocus onClick={reportIssue} onBlur={() => setMenu(null)}>
                <span>Report issue</span>
              </button>
            ) : null}
            <ImportMenuItems v={v} cardId={cardId} shotId={shotId} autoFocus={!canReport} close={() => setMenu(null)} run={run} />
          </div>,
          document.body,
        )
          : null}
      </>
    );
  }

  const showPoster = !lod && v.assetId !== '' && v.state === 'ready' && brokenPoster !== posterKey;
  // C7: below 40% zoom a card is a flat block, so the dashed empty outline (costly to paint on hundreds of cards while
  // panning) is dropped; failed and paused keep their state border.
  const modifier = lod && badge.modifier === 'empty' ? null : badge.modifier;
  const cls = ['k-vcard', modifier === null ? '' : `k-vcard--${modifier}`, canvasSelected ? 'k-vcard--selected' : ''].filter(Boolean).join(' ');
  const pills = !lod && WITH_PILLS.has(v.state);
  const line = badge.note !== null && badge.note.at !== 'poster' ? badge.note : null;

  return (
    <div
      className={cls}
      data-testid="generation-card"
      data-card-id={cardId}
      data-state={v.state === '' ? 'none' : v.state}
      tabIndex={0}
      role="group"
      aria-label={isSheet ? 'Sheet' : 'Shot video'}
      onMouseEnter={onEnter}
      onMouseMove={onEnter}
      onMouseLeave={stop}
      onDoubleClick={(e) => void (!inButton(e.target) && open())}
      onKeyDown={onKeyDown}
    >
      <div className="k-poster">
        {showPoster ? (
          <img
            key={posterKey}
            className={styles['media']}
            src={isSheet ? imageUrl(v.projectId, v.assetId) : mediaUrl(v.projectId, v.assetId, 'poster')}
            alt=""
            draggable={false}
            onError={() => setBrokenPoster(posterKey)}
          />
        ) : null}
        {playing ? (
          <video className={styles['media']} src={mediaUrl(v.projectId, v.assetId, 'proxy')} muted loop autoPlay playsInline preload="none" />
        ) : null}
        <span className="k-poster__tl">
          <StateBadge badge={badge} />
        </span>
        {lod ? null : frames.chips}
        {lod ? null : (
          <>
            {badge.modifier === 'empty' ? (
              <>
                <Icon name="image" size={20} />
                <span>No video yet</span>
              </>
            ) : null}
            {badge.note?.at === 'poster' ? <span data-testid="card-note">{badge.note.text}</span> : null}
            {badge.elapsed ? (
              <span style={POSTER_MONO} data-testid="card-elapsed">
                <Elapsed since={v.submittedAt} />
              </span>
            ) : null}
            {v.state === 'downloading' && v.pct !== null ? <span style={POSTER_MONO}>{`${v.pct}%`}</span> : null}
            {v.state === 'ready' && !isSheet && !playing ? (
              <span className="k-play" style={{ position: 'relative' }}>
                <Icon name="play" size={14} />
              </span>
            ) : null}
          </>
        )}
        {pills && durationSec !== undefined ? <span className="k-pill k-pill--l">{`${durationSec} s`}</span> : null}
        {pills && v.takeCount > 0 ? <span className="k-pill k-pill--r">{takesLabel(v.takeCount)}</span> : null}
      </div>
      {WITH_PROGRESS.has(v.state) ? (
        <Progress
          indeterminate={!(v.state === 'downloading' && v.pct !== null)}
          value={v.state === 'downloading' && v.pct !== null ? v.pct : 0}
          label="Progress"
        />
      ) : null}
      {shotId !== undefined ? (
        <div className="k-vcard__row">
          <span className="k-vcard__id">{shotId}</span>
        </div>
      ) : null}
      {line !== null ? (
        <div className={line.at === 'err' ? 'k-vcard__err' : 'k-vcard__warn'} data-testid="card-note">
          {line.text}
        </div>
      ) : prompt !== undefined ? (
        <div className="k-vcard__prompt">{prompt}</div>
      ) : null}
      {badge.action === 'retry' ? (
        <div className="k-vcard__row nodrag">
          <span style={{ marginLeft: 'auto', color: 'var(--text-secondary)' }}>
            <button className="k-iconbtn" type="button" aria-label="Retry" disabled={busy} onClick={act}>
              <Icon name="refresh" size={15} />
            </button>
          </span>
        </div>
      ) : null}
      {badge.action === 'regenerate' ? (
        <div className={`${styles['actions']} nodrag`}>
          <Button className="k-btn--sm" disabled={busy || v.lookLocked === true} onClick={act}>
            Regenerate
          </Button>
        </div>
      ) : null}
      {badge.action === 'resolve' && !confirming ? (
        <div className={`${styles['actions']} nodrag`}>
          <Button className="k-btn--sm" disabled={busy} onClick={() => run(() => checkThenConfirm(v, cardId, () => setConfirming(true)))}>
            Resubmit
          </Button>
          <Button className="k-btn--sm" variant="ghost" disabled={busy} onClick={() => resolve('abandon')}>
            Abandon
          </Button>
        </div>
      ) : null}
      {badge.action === 'resolve' && confirming ? (
        <div className={`${styles['actions']} nodrag`} data-testid="confirm-resubmit">
          <span className={`caption ${styles['warn']}`}>This may charge twice</span>
          <Button className="k-btn--sm" variant="primary" disabled={busy} onClick={() => resolve('resubmit')}>
            Confirm
          </Button>
          <Button className="k-btn--sm" variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      ) : null}
      {frames.strip}
      {error !== null ? (
        <div className={`caption ${styles['error']}`} role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
});
