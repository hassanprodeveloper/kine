// Video card, k-vcard (canvas-nodes.md "Video card"): every state of reference/canvas-node-spec.html,
// markup from reference/canvas-full-pipeline.html. The k-vcard--<state> modifiers are state markers the
// reference carries; only --selected, --failed, --paused, --unknown and --empty have rules in bundle.css.
import type { HTMLAttributes, ReactNode } from 'react';
import { Icon } from '../../shell/icons';
import { clampPercent } from '../../app/clampPercent';
import { ProgressBar } from '../../ui/kit';
import { Badge, type BadgeSpec } from './Badge';
import styles from './VideoCard.module.css';

export type VideoCardState =
  | 'preparing'
  | 'empty'
  | 'waiting'
  | 'submitting'
  | 'generating'
  | 'downloading'
  | 'ready'
  | 'approved'
  | 'paused'
  | 'failed'
  | 'unknown';

export interface VideoCardProps {
  state: VideoCardState;
  /** Shot id, "SH01". */
  shotId: string;
  selected?: boolean;
  /** Two-line prompt (every state except preparing, paused, failed, unknown). */
  prompt?: string;
  /** Placeholder poster (fill colour and the shade band over its lower third) until a real poster exists;
   *  colours are fixture data only. */
  poster?: { color: string; shade: string };
  /** Duration pill, "12 s". */
  duration?: string;
  /** Take count pill, "3 takes". */
  takes?: string;
  /** Lettered avatars of the attached sheet references. */
  avatars?: readonly string[];
  /** Model quality, "Draft 480p" or "Final". */
  quality?: string;
  /** Progress bar fill in percent (submitting, generating, downloading). */
  progress?: number;
  /** Generating: elapsed time, "0:42". */
  elapsed?: string;
  /** Waiting: what the card waits for, "After SH03 is approved". */
  waitingFor?: string;
  /** Paused / unknown warning, or failed error text. */
  message?: string;
  /** Live card (S2-T15): the resolved poster image, drawn inside `.k-poster` on the states that draw a poster. */
  posterSrc?: string;
  onPosterError?(): void;
  /** Re-keys the poster image when the derived poster asset changes (a pending poster is not served yet). */
  posterKey?: string;
  /** Live card: the muted hover proxy, drawn over the poster in place of the play glyph. */
  proxySrc?: string;
  /** Live card: the unknown card's Resubmit control (DL-131: Retry and Generate live in the details panel). */
  retryControl?: ReactNode;
  /** Live card: rows under the bottom row (the resubmit confirm, an error line). */
  footer?: ReactNode;
  /** Live shot card (DL-131): the issues glyph, drawn at the right of the meta line under the poster (not at low zoom). */
  posterOverlay?: ReactNode;
  /** C7: below 40% zoom the poster well holds only the badge (no image, glyph, pills or centre text). */
  lod?: boolean;
  /** Live card: test hooks, focus and pointer handlers of the root. */
  rootProps?: HTMLAttributes<HTMLDivElement> & { [k: `data-${string}`]: string | undefined };
}

const MEDIA = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' } as const;

const BADGES: Record<VideoCardState, BadgeSpec> = {
  preparing: { tone: 'neutral', icon: 'loader', label: 'Preparing' },
  empty: { tone: 'neutral', icon: 'plus', label: 'Not generated' },
  waiting: { tone: 'neutral', icon: 'clock', label: 'Waiting' },
  submitting: { tone: 'brand', icon: 'loader', label: 'Submitting' },
  generating: { tone: 'brand', icon: 'loader', label: 'Generating' },
  downloading: { tone: 'brand', icon: 'download', label: 'Downloading' },
  ready: { tone: 'neutral', icon: 'check', label: 'Ready' },
  approved: { tone: 'success', icon: 'check', label: 'Approved' },
  paused: { tone: 'warning', icon: 'pause', label: 'Paused' },
  failed: { tone: 'danger', icon: 'alert', label: 'Failed' },
  unknown: { tone: 'warning', icon: 'info', label: 'Unknown' },
};

const WITH_POSTER: ReadonlySet<VideoCardState> = new Set(['ready', 'approved', 'paused', 'failed']);
const WITH_PILLS: ReadonlySet<VideoCardState> = new Set(['generating', 'downloading', 'ready', 'approved', 'paused', 'failed']);
const WITH_PROGRESS: ReadonlySet<VideoCardState> = new Set(['submitting', 'generating', 'downloading']);

function Poster(p: VideoCardProps) {
  const { state } = p;
  const lod = p.lod === true;
  const proxy = !lod && p.proxySrc !== undefined;
  return (
    <div className="k-poster" data-part="poster">
      {!lod && WITH_POSTER.has(state) && p.posterSrc !== undefined && (
        <img key={p.posterKey} style={MEDIA} src={p.posterSrc} alt="" draggable={false} onError={p.onPosterError} />
      )}
      {proxy && <video style={MEDIA} src={p.proxySrc} muted loop autoPlay playsInline preload="none" />}
      {!lod && WITH_POSTER.has(state) && p.posterSrc === undefined && p.poster !== undefined && (
        <>
          <div style={{ position: 'absolute', inset: 0, background: p.poster.color }} />
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '34%', background: p.poster.shade }} />
        </>
      )}
      {/* DL-131: the badge sits under the shot name, and only for an approved card; below 40% zoom the poster keeps the state badge. */}
      {lod ? (
        <span className="k-poster__tl" data-testid="card-badge">
          <Badge {...BADGES[state]} />
        </span>
      ) : null}
      {lod ? null : <PosterBody {...p} playing={proxy} />}
      {WITH_PROGRESS.has(state) && (
        <div className={styles.progress}>
          <ProgressBar aria-label="Generating" showValue={false} isIndeterminate={p.progress === undefined} value={clampPercent(p.progress ?? 0)} />
        </div>
      )}
    </div>
  );
}

function PosterBody(p: VideoCardProps & { playing: boolean }) {
  const { state } = p;
  return (
    <>
      {state === 'preparing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-2)', width: '70%' }}>
          <div className="k-skel" />
          <div className="k-skel" style={{ width: '60%' }} />
        </div>
      )}
      {state === 'empty' && (
        <>
          <Icon name="image" size={20} />
          <span>No video yet</span>
        </>
      )}
      {state === 'waiting' && (p.waitingFor ?? '') !== '' && <span data-testid="card-note">{p.waitingFor}</span>}
      {state === 'submitting' && <span data-testid="card-note">Sending to provider</span>}
      {(state === 'generating' || state === 'downloading') && (
        <span data-testid={state === 'generating' ? 'card-elapsed' : undefined} style={{ font: '500 13px/16px var(--font-mono)' /* kine-allow: ref canvas-full-pipeline.html (no exact type class) */, color: 'var(--text-secondary)' }}>
          {state === 'generating' ? p.elapsed : `${p.progress ?? 0}%`}
        </span>
      )}
      {(state === 'ready' || state === 'approved') && !p.playing && (
        <span className="k-play" style={{ position: 'relative' }}>
          <Icon name="play" size={14} />
        </span>
      )}
      {state === 'paused' && <span style={{ position: 'relative', display: 'none' }} />}
      {WITH_PILLS.has(state) && (
        <>
          {p.duration !== undefined && <span className="k-pill k-pill--l">{p.duration}</span>}
        </>
      )}
    </>
  );
}

function Avatars({ letters }: { letters: readonly string[] }) {
  return (
    <span className="k-avs">
      {letters.map((l, i) => (
        <span className="k-av" key={`${l}${i}`}>
          {l}
        </span>
      ))}
    </span>
  );
}

export function VideoCard(p: VideoCardProps) {
  const { state, shotId, selected = false, rootProps } = p;
  // C7: the dashed empty outline is dropped below 40% zoom (it is costly to paint on hundreds of cards while panning).
  const modifier = p.lod === true && state === 'empty' ? '' : ` k-vcard--${state}`;
  const cls = `k-vcard${modifier}${selected ? ' k-vcard--selected' : ''}`;
  if (state === 'preparing') {
    return (
      <div className={cls} data-shot={shotId} data-card-state={state} data-selected={selected} {...rootProps}>
        <Poster {...p} />
        <div className="k-vcard__row">
          <span className="k-vcard__id">{shotId}</span>
        </div>
        <div className="k-skel" style={{ marginTop: 'var(--spacing-1)' }} />
        <div className="k-skel" style={{ width: '80%' }} />
        <div className="k-skel" style={{ width: '50%' }} />
      </div>
    );
  }
  // DL-131: only the unknown card keeps a control (Resubmit); Retry and Generate live in the details panel.
  const retry = state === 'unknown';
  return (
    <div className={cls} data-shot={shotId} data-card-state={state} data-selected={selected} {...rootProps}>
      <Poster {...p} />
      <div className="k-vcard__row">
        <span className="k-vcard__id">{shotId}</span>
        <span style={{ marginLeft: 'auto' }}>
          <Avatars letters={p.avatars ?? []} />
        </span>
      </div>
      {state === 'failed' ? (
        <div className="k-vcard__err" data-part="error" data-testid="card-note">{p.message}</div>
      ) : state === 'paused' || state === 'unknown' ? (
        <div className="k-vcard__warn" data-part="warning" data-testid="card-note">{p.message}</div>
      ) : (p.prompt ?? '') !== '' ? (
        <div className="k-vcard__prompt">{p.prompt}</div>
      ) : null}
      <div className={retry ? 'k-vcard__row nodrag' : 'k-vcard__row'}>
        <span className="k-vcard__q" style={{ margin: 0 }} data-testid="card-meta">
          {[p.quality, p.takes].filter((x) => x !== undefined && x !== '').join(' · ')}
        </span>
        <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 'var(--spacing-2)' }}>
          {state === 'approved' && p.lod !== true ? (
            <span data-testid="card-badge">
              <Badge {...BADGES[state]} />
            </span>
          ) : null}
          {p.lod === true ? null : p.posterOverlay}
          {retry ? <span style={{ color: 'var(--text-secondary)' }}>{p.retryControl === undefined ? <Icon name="refresh" size={15} /> : p.retryControl}</span> : null}
        </span>
      </div>
      {p.footer}
    </div>
  );
}
