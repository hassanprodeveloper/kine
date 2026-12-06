// History card, k-gen (GenerationCard.md; markup from reference/home-a-history.html and home-spec.html card states).
// H11 star on ready cards, H13 failed, H14 unknown, H15 paused. Card click is Unspecified (behavior-and-motion.md §6).
import { Icon, type IconKey } from '../../shell/icons';
import { Button, ProgressBar, ToggleButton } from '../../ui/kit';
import styles from './HistoryGrid.module.css';
import { useHoverPlayer } from './useHoverPlayer';
import type { GenItem, GenState } from './types';

interface BadgeSpec {
  tone: '' | ' k-badge--brand' | ' k-badge--success' | ' k-badge--warning' | ' k-badge--danger';
  icon: IconKey;
  label: string;
}

const BADGE: Record<GenState, BadgeSpec> = {
  refining: { tone: ' k-badge--brand', icon: 'sparkle', label: 'Refining prompt' },
  submitting: { tone: ' k-badge--brand', icon: 'loader', label: 'Submitting' },
  waiting: { tone: '', icon: 'clock', label: 'Waiting' },
  generating: { tone: ' k-badge--brand', icon: 'loader', label: 'Generating' },
  downloading: { tone: ' k-badge--brand', icon: 'download', label: 'Downloading' },
  ready: { tone: ' k-badge--success', icon: 'check', label: 'Ready' },
  failed: { tone: ' k-badge--danger', icon: 'alert', label: 'Failed' },
  paused: { tone: ' k-badge--warning', icon: 'pause', label: 'Paused' },
  unknown: { tone: ' k-badge--warning', icon: 'info', label: 'Unknown' },
};

/** Thumb captions per state (home-a-history.html, home-spec.html). */
const CAPTION: Partial<Record<GenState, string>> = {
  refining: 'Claude is rewriting your prompt',
  submitting: 'Sending to provider',
  waiting: 'Waiting for a free slot',
};

/** Body copy that replaces the prompt (home-a-history.html). */
const NOTE: Partial<Record<GenState, string>> = {
  paused: 'Offline. Resumes when you reconnect.',
  unknown: 'Submit not confirmed. Check status before retrying.',
};

export interface GenCardProps {
  item: GenItem;
  onToggleFavorite?(id: string): void;
  onRetry?(id: string): void;
  /** A retry is in flight: the button is disabled. */
  busy?: boolean;
  /** DL-99: Report issue on a ready take (A-xx: no reference draws it; nearest pattern is the card's Retry button). */
  onReport?(id: string): void;
}

export function GenCard({ item, onToggleFavorite, onRetry, busy, onReport }: GenCardProps) {
  const badge = BADGE[item.state];
  const typeIcon: IconKey = item.type === 'video' ? 'film' : 'image';
  const caption = CAPTION[item.state];
  const note = NOTE[item.state];
  const fav = item.favorite === true;
  const player = useHoverPlayer(item.id, item.state === 'ready' && item.type === 'video' && item.proxySrc !== undefined);
  const retry = (
    <div className={styles.actions}>
      <Button size="sm" isDisabled={busy === true} aria-busy={busy === true} onPress={() => onRetry?.(item.id)}>
        <Icon name="refresh" size={14} />
        <span>Retry</span>
      </Button>
    </div>
  );
  return (
    <div className={item.state === 'failed' ? 'k-gen k-gen--failed' : 'k-gen'} data-state={item.state} data-testid="gen-card">
      <div className="k-gen__thumb" data-testid="gen-thumb" onMouseEnter={player.onEnter} onMouseMove={player.onEnter} onMouseLeave={player.onLeave}>
        <span className="k-gen__badge">
          <span className={`k-badge${badge.tone}`} data-testid="gen-badge">
            <Icon name={badge.icon} size={12} />
            {badge.label}
          </span>
        </span>
        {caption !== undefined ? (
          <span className="label" style={{ color: 'var(--text-secondary)' }}>
            {caption}
          </span>
        ) : null}
        {item.state === 'generating' || item.state === 'downloading' ? (
          // kine-allow: ref home-a-history.html (500 13px/16px mono has no exact type class)
          <span style={{ font: '500 13px/16px var(--font-mono)', color: 'var(--text-secondary)' }}>
            {item.state === 'generating' ? item.elapsed : `${item.progress ?? 0}%`}
          </span>
        ) : null}
        {item.state === 'failed' || item.state === 'paused' || item.state === 'unknown' ? <Icon name={typeIcon} size={26} /> : null}
        {item.state === 'ready' ? (
          <>
            <div style={{ position: 'absolute', inset: 0, background: item.poster }} />
            {/* Poster shade: the caller sets --poster-shade (reference literal, no token; kept in fixtures/ under guard G10). */}
            <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '34%', background: 'var(--poster-shade)' }} />
            {player.playing ? (
              // kine-allow: fills the thumb like the poster layer (same absolute inset pattern)
              <video style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} src={item.proxySrc} muted loop autoPlay playsInline preload="none" />
            ) : null}
            {item.type === 'video' ? (
              <>
                <span className="k-play" data-testid="gen-play" style={{ position: 'relative' }}>
                  <Icon name="play" size={14} />
                </span>
                {item.duration !== undefined && item.duration !== '' ? <span className="k-pill k-pill--l">{item.duration}</span> : null}
              </>
            ) : (
              <span className="k-pill k-pill--l" style={{ fontFamily: 'var(--font-sans)' }}>
                Image
              </span>
            )}
            <span className={styles.fav}>
              <ToggleButton variant="quiet" aria-label="Favorite" isSelected={fav} onChange={() => onToggleFavorite?.(item.id)}>
                <Icon name="star" size={15} fill={fav ? 'currentColor' : 'none'} />
              </ToggleButton>
            </span>
          </>
        ) : null}
      </div>
      <div className="k-gen__body">
        {item.state === 'failed' ? (
          <>
            <div className="k-gen__error" data-testid="gen-error">
              <Icon name="alert" size={13} />
              <span>{item.reason !== undefined && item.reason.trim() !== '' ? item.reason : 'Generation failed. Try again.'}</span>
            </div>
            {retry}
          </>
        ) : note !== undefined ? (
          <div className="k-gen__prompt" data-testid="gen-prompt" style={{ color: 'var(--warning-text)' }}>
            {note}
          </div>
        ) : (
          <div className="k-gen__prompt" data-testid="gen-prompt">{item.prompt}</div>
        )}
        {item.state === 'unknown' && item.reason !== undefined ? (
          <div className="k-gen__error" role="alert" data-testid="gen-error">
            <Icon name="alert" size={13} />
            <span>{item.reason}</span>
          </div>
        ) : null}
        {item.state === 'unknown' ? retry : null}
        {item.state === 'ready' && onReport !== undefined ? (
          <div className={styles.actions}>
            <Button size="sm" onPress={() => onReport(item.id)}>
              Report issue
            </Button>
          </div>
        ) : null}
        {item.state === 'refining' ? (
          <ProgressBar aria-label="Refining" showValue={false} isIndeterminate />
        ) : null}
        {item.state === 'submitting' || item.state === 'generating' || item.state === 'downloading' ? (
          <ProgressBar aria-label="Generating" showValue={false} value={Math.min(100, Math.max(0, item.progress ?? 0))} />
        ) : null}
        <div className="k-gen__row">
          <Icon name={typeIcon} size={12} />
          <span style={{ color: 'var(--text-secondary)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {item.meta}
          </span>
          <span style={{ marginLeft: 'auto', flex: 'none', whiteSpace: 'nowrap' }}>{item.time}</span>
        </div>
      </div>
    </div>
  );
}
