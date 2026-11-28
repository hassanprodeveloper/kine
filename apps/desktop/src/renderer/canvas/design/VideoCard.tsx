// Video card, k-vcard (canvas-nodes.md "Video card"): every state of reference/canvas-node-spec.html,
// markup from reference/canvas-full-pipeline.html. The k-vcard--<state> modifiers are state markers the
// reference carries; only --selected, --failed, --paused, --unknown and --empty have rules in bundle.css.
import { Icon } from '../../shell/icons';
import { Badge, type BadgeSpec } from './Badge';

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
  /** Empty card: show the Generate button instead of the model quality. */
  showGenerate?: boolean;
  onGenerate?(): void;
}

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
  return (
    <div className="k-poster">
      {WITH_POSTER.has(state) && p.poster !== undefined && (
        <>
          <div style={{ position: 'absolute', inset: 0, background: p.poster.color }} />
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '34%', background: p.poster.shade }} />
        </>
      )}
      <span className="k-poster__tl">
        <Badge {...BADGES[state]} />
      </span>
      {state === 'preparing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '70%' }}>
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
      {state === 'waiting' && <span>{p.waitingFor}</span>}
      {state === 'submitting' && <span>Sending to provider</span>}
      {(state === 'generating' || state === 'downloading') && (
        <span style={{ font: '500 13px/16px var(--font-mono)' /* kine-allow: ref canvas-full-pipeline.html (no exact type class) */, color: 'var(--text-secondary)' }}>
          {state === 'generating' ? p.elapsed : `${p.progress ?? 0}%`}
        </span>
      )}
      {(state === 'ready' || state === 'approved') && (
        <span className="k-play" style={{ position: 'relative' }}>
          <Icon name="play" size={14} />
        </span>
      )}
      {state === 'paused' && <span style={{ position: 'relative', display: 'none' }} />}
      {WITH_PILLS.has(state) && (
        <>
          <span className="k-pill k-pill--l">{p.duration}</span>
          <span className="k-pill k-pill--r">{p.takes}</span>
        </>
      )}
    </div>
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
  const { state, shotId, selected = false } = p;
  const cls = `k-vcard k-vcard--${state}${selected ? ' k-vcard--selected' : ''}`;
  if (state === 'preparing') {
    return (
      <div className={cls} data-shot={shotId}>
        <Poster {...p} />
        <div className="k-vcard__row">
          <span className="k-vcard__id">{shotId}</span>
        </div>
        <div className="k-skel" style={{ marginTop: 4 }} />
        <div className="k-skel" style={{ width: '80%' }} />
        <div className="k-skel" style={{ width: '50%' }} />
      </div>
    );
  }
  const retry = state === 'failed' || state === 'unknown';
  return (
    <div className={cls} data-shot={shotId}>
      <Poster {...p} />
      {WITH_PROGRESS.has(state) && (
        <div className="k-progress">
          <div className="k-progress__fill" style={{ width: `${p.progress ?? 0}%` }} />
        </div>
      )}
      <div className="k-vcard__row">
        <span className="k-vcard__id">{shotId}</span>
      </div>
      {state === 'failed' ? (
        <div className="k-vcard__err">{p.message}</div>
      ) : state === 'paused' || state === 'unknown' ? (
        <div className="k-vcard__warn">{p.message}</div>
      ) : (
        <div className="k-vcard__prompt">{p.prompt}</div>
      )}
      <div className="k-vcard__row">
        <Avatars letters={p.avatars ?? []} />
        {retry ? (
          <span style={{ marginLeft: 'auto', color: 'var(--text-secondary)' }}>
            <Icon name="refresh" size={15} />
          </span>
        ) : state === 'empty' && p.showGenerate === true ? (
          <span style={{ marginLeft: 'auto' }}>
            <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={p.onGenerate}>
              <Icon name="sparkle" size={15} />
              Generate
            </button>
          </span>
        ) : (
          <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-muted)' }}>
            <Icon name="mic" size={12} />
            <span className="k-vcard__q" style={{ margin: 0 }}>
              {p.quality}
            </span>
          </span>
        )}
      </div>
    </div>
  );
}
