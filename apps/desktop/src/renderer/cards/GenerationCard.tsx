// Generation card (13 §4, §7, §9): the status badge of a card's current take (a projection of its latest attempt, 04 §3),
// the poster, and the muted proxy preview on hover. A plain memoized component `GenerationCard {cardId}`, not a flow node.
// It reads its own fields with one shallow-compared selector, so one attempt update re-renders exactly this card (13 §10).
import { memo, useCallback, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Film, RotateCcw, X } from 'lucide-react';
import { getKine } from '../kine';
import { openOverlay, useKine, type KineState } from '../store';
import { subscribeTicker, tickerStore } from '../store/ticker';
import { Badge, Button, type BadgeTone } from '../ui';
import { playerPool } from './player-pool';
import styles from './GenerationCard.module.css';

declare const __KINE_TEST_MODE__: boolean;

const ICON = { size: 16, strokeWidth: 1.5 } as const;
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

const oneLine = (text: string): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > REASON_MAX ? `${t.slice(0, REASON_MAX - 1)}…` : t;
};

export interface BadgeSpec {
  tone: BadgeTone;
  /** Text before the elapsed time when `elapsed` is set. */
  text: string;
  /** Generating: ` · mm:ss` follows, from the shared ticker. */
  elapsed: boolean;
  pulse: boolean;
  action: 'retry' | 'regenerate' | 'resolve' | null;
  failed: boolean;
}

/** The 13 §4 badge table: attempt state -> text, tone and action. */
export function badgeFor(v: Pick<CardView, 'state' | 'pauseReason' | 'errorMessage' | 'pct' | 'selected' | 'takeCount'>): BadgeSpec {
  const base = { elapsed: false, pulse: false, action: null, failed: false } as const;
  switch (v.state) {
    case 'waiting': {
      const text = v.pauseReason === 'blocked_chain' || v.pauseReason === 'limiter' ? (PAUSE_TEXT[v.pauseReason] ?? 'Waiting') : 'Waiting';
      return { ...base, tone: 'neutral', text };
    }
    case 'paused':
      return { ...base, tone: 'warning', text: `Paused · ${PAUSE_TEXT[v.pauseReason] ?? 'Paused'}` };
    case 'submitting':
      return { ...base, tone: 'accent', text: 'Submitted' };
    case 'unknown':
      return { ...base, tone: 'warning', text: 'Needs check', action: 'resolve' };
    case 'generating':
      return { ...base, tone: 'accent', text: 'Generating', elapsed: true, pulse: true };
    case 'downloading':
      return { ...base, tone: 'accent', text: v.pct === null ? 'Downloading' : `Downloading · ${v.pct}%` };
    case 'ready':
      return { ...base, tone: 'success', text: `Ready${v.selected ? ' ★' : ''}${v.takeCount > 1 ? ` · ${v.takeCount} takes` : ''}` };
    case 'failed':
      return { ...base, tone: 'danger', text: v.errorMessage === '' ? 'Failed' : `Failed · ${oneLine(v.errorMessage)}`, action: 'retry', failed: true };
    case 'cancelled':
      return { ...base, tone: 'neutral', text: 'Cancelled', action: 'regenerate' };
    case 'lost':
      return { ...base, tone: 'neutral', text: 'Lost', action: 'regenerate' };
    default:
      return { ...base, tone: 'neutral', text: 'No takes' };
  }
}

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

const mediaUrl = (projectId: string, assetId: string, variant: 'poster' | 'proxy'): string => `app-media://p/${projectId}/${assetId}?v=${variant}`;
/** A sheet take is an image: no `?v=`, the engine picks the variant by kind (Q-1-92, Q-2-57). */
export const imageUrl = (projectId: string, assetId: string): string => `app-media://p/${projectId}/${assetId}`;

export const GenerationCard = memo(function GenerationCard({ cardId }: { cardId: string }) {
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
  const playable = !isSheet && v.state === 'ready' && v.assetId !== '';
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
  const showPoster = v.assetId !== '' && v.state === 'ready' && brokenPoster !== posterKey;
  const cls = [styles['card'], badge.failed ? styles['failed'] : ''].filter(Boolean).join(' ');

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
      <div className={styles['stage']}>
        {showPoster ? (
          <img
            key={posterKey}
            className={styles['poster']}
            src={isSheet ? imageUrl(v.projectId, v.assetId) : mediaUrl(v.projectId, v.assetId, 'poster')}
            alt=""
            draggable={false}
            onError={() => setBrokenPoster(posterKey)}
          />
        ) : (
          <div className={styles['placeholder']}>
            <Film {...ICON} />
          </div>
        )}
        {playing ? (
          <video className={styles['video']} src={mediaUrl(v.projectId, v.assetId, 'proxy')} muted loop autoPlay playsInline preload="none" />
        ) : null}
      </div>
      <div className={`${styles['row']} nodrag`}>
        <span className={badge.pulse ? styles['pulse'] : undefined} data-testid="card-badge">
          <Badge tone={badge.tone}>
            {badge.text}
            {badge.elapsed ? (
              <>
                {' · '}
                <Elapsed since={v.submittedAt} />
              </>
            ) : null}
          </Badge>
        </span>
        {badge.action === 'retry' || badge.action === 'regenerate' ? (
          <Button disabled={busy} onClick={act}>
            <RotateCcw {...ICON} /> {badge.action === 'retry' ? 'Retry' : 'Regenerate'}
          </Button>
        ) : null}
        {badge.action === 'resolve' && !confirming ? (
          <>
            <Button disabled={busy} onClick={() => setConfirming(true)}>
              <RotateCcw {...ICON} /> Resubmit
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => resolve('abandon')}>
              <X {...ICON} /> Abandon
            </Button>
          </>
        ) : null}
      </div>
      {badge.action === 'resolve' && confirming ? (
        <div className={`${styles['row']} nodrag`} data-testid="confirm-resubmit">
          <span className={styles['warn']}>This may charge twice</span>
          <Button variant="primary" disabled={busy} onClick={() => resolve('resubmit')}>
            Confirm
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      ) : null}
      {error !== null ? (
        <div className={styles['error']} role="alert">
          {error}
        </div>
      ) : null}
    </div>
  );
});
