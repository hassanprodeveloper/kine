// Generation card (13 §4, §7, §9): the status badge of a card's current take (a projection of its latest attempt, 04 §3),
// the poster, and the muted proxy preview on hover. A plain memoized component `GenerationCard {cardId}`, not a flow node.
// It reads its own fields with one shallow-compared selector, so one attempt update re-renders exactly this card (13 §10).
// Drawn as the design's video card, k-vcard (canvas-nodes.md "Video card", reference/canvas-node-spec.html, DL-48).
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { useViewportStore } from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import { getKine } from '../kine';
import { Icon, type IconKey } from '../shell/icons';
import { openOverlay, useKine, type KineState } from '../store';
import { subscribeTicker, tickerStore } from '../store/ticker';
import { Button, type BadgeTone } from '../ui';
import { playerPool } from './player-pool';
import styles from './GenerationCard.module.css';

declare const __KINE_TEST_MODE__: boolean;

/** C7: below this zoom the card draws no poster image, video or thumbnail. */
export const LOD_ZOOM = 0.4;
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
  /** Download percent (volatile `download.progress`), only while downloading; null when unknown. */
  pct: number | null;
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
    pct,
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
  /** C7 level of detail from the flow node (`useLowZoom`): no poster image, video, play glyph or pills. */
  lod?: boolean;
}

/**
 * C7: true below 40% zoom. One boolean per caller, so a zoom change re-renders only when it crosses 40%. It reads the flow
 * store, so call it only in a component that renders inside React Flow (a node), never in a component tests render alone.
 */
export const useLowZoom = (): boolean => useViewportStore((s) => s.transform[2] < LOD_ZOOM);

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
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useRef(true);

  const stop = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    playerPool.release(cardId);
    setPlaying(false);
  }, [cardId]);
  useEffect(() => () => {
    live.current = false;
    if (timer.current !== null) clearTimeout(timer.current);
    playerPool.release(cardId);
  }, [cardId]);

  const isSheet = v.kind === 'sheet';
  const playable = !isSheet && !lod && v.state === 'ready' && v.assetId !== '';
  // A card that stops being playable (new take, retry) drops its player.
  useEffect(() => {
    if (!playable) stop();
  }, [playable, stop]);

  // Also run on a move inside the card: a pointer that was already resting here when the card became ready (it was not
  // playable at its enter) still counts as hovering. Idempotent while a timer runs or the player is up.
  const onEnter = (): void => {
    if (!playable || timer.current !== null || playing) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      playerPool.acquire(cardId, () => setPlaying(false));
      setPlaying(true);
    }, HOVER_DELAY_MS);
  };

  // Retry, Regenerate and the Needs-check controls are buttons: their clicks and keys never open the overlay.
  const inButton = (t: EventTarget): boolean => t instanceof Element && t.closest('button') !== null;
  const open = (): void => {
    if (v.takeId !== '' && !isSheet) openOverlay(v.takeId); // the detail overlay plays video takes
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (e.key === 'Enter' && e.target === e.currentTarget && !inButton(e.target)) open();
  };

  const run = (work: () => Promise<unknown>): void => {
    setBusy(true);
    setError(null);
    work()
      .catch((err: unknown) => {
        if (live.current) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (live.current) setBusy(false);
      });
  };
  const stream = `project:${v.projectId}` as const;
  const act = (): void => {
    if (badge.action === 'retry') run(() => getKine().command('attempt.retry', { attemptId: v.attemptId, asIs: true }, stream));
    else if (badge.action === 'regenerate') {
      // `card.generate` rejects sheet cards (Q-2-45): their takes come from `sheet.generate`.
      if (isSheet) run(() => getKine().command('sheet.generate', { lookId: v.lookId }, stream));
      else run(() => getKine().command('card.generate', { cardId }, stream));
    }
  };
  // Q-1-120: Needs check offers Resubmit (after an inline confirm, DL-29: it may bill twice) and Abandon.
  const resolve = (action: 'resubmit' | 'abandon'): void => {
    setConfirming(false);
    run(() => getKine().command('attempt.confirmUnknown', { attemptId: v.attemptId, action }, stream));
  };
  // A new state (the attempt moved on) closes the confirm step.
  useEffect(() => setConfirming(false), [v.state, v.attemptId]);

  const posterKey = `${v.assetId}:${v.posterId}`;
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
        <div className={v.state === 'downloading' && v.pct !== null ? 'k-progress' : 'k-progress k-progress--indeterminate'}>
          <div className="k-progress__fill" style={v.state === 'downloading' && v.pct !== null ? { width: `${v.pct}%` } : undefined} />
        </div>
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
          <Button className="k-btn--sm" disabled={busy} onClick={act}>
            Regenerate
          </Button>
        </div>
      ) : null}
      {badge.action === 'resolve' && !confirming ? (
        <div className={`${styles['actions']} nodrag`}>
          <Button className="k-btn--sm" disabled={busy} onClick={() => setConfirming(true)}>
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
      {error !== null ? (
        <div className={`caption ${styles['error']}`} role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
});
