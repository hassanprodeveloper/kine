// DL-99 (5): two takes side by side. Images sit next to each other; videos are two players kept in sync (play, pause and seek on one
// drive the other). "Accept" selects the new take, "Keep previous" closes. Media is `app-media://` by asset id, never a path.
import { useRef, type SyntheticEvent } from 'react';
import type { TakeDetailResult } from '@kine/schema';
import { Button } from '../ui';
import styles from './Overlay.module.css';

/** Seconds of drift that a seek on one player is mirrored for (smaller differences are the echo of our own seek). */
const DRIFT = 0.05;

/** The minimal player surface the sync touches. */
export interface SyncPlayer {
  currentTime: number;
  paused: boolean;
  play(): Promise<void> | void;
  pause(): void;
}

/** Mirrors `event` (play, pause, seeked) from `from` onto `to`. Idempotent, so the echo events it causes change nothing. */
export function mirror(event: 'play' | 'pause' | 'seeked', from: SyncPlayer, to: SyncPlayer): void {
  if (Math.abs(to.currentTime - from.currentTime) > DRIFT) to.currentTime = from.currentTime;
  if (event === 'play' && to.paused) void Promise.resolve(to.play()).catch(() => undefined);
  if (event === 'pause' && !to.paused) to.pause();
}

export interface TakeCompareProps {
  projectId: string;
  /** The revised (or viewed) take: Accept selects it. */
  next: TakeDetailResult;
  /** The take it is compared with: Keep previous leaves it as it is. */
  current: TakeDetailResult;
  onAccept(): void;
  onKeep(): void;
  busy?: boolean;
  error?: string | null;
}

const url = (projectId: string, assetId: string): string => `app-media://p/${projectId}/${assetId}?v=original`;

export default function TakeCompare({ projectId, next, current, onAccept, onKeep, busy = false, error = null }: TakeCompareProps) {
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const sync = (from: typeof a, to: typeof b) => (e: SyntheticEvent<HTMLVideoElement>) => {
    const type = e.type === 'seeked' || e.type === 'play' || e.type === 'pause' ? e.type : null;
    if (type !== null && from.current !== null && to.current !== null) mirror(type, from.current, to.current);
  };
  const pane = (d: TakeDetailResult, label: string, self: typeof a, other: typeof b) => (
    <figure className={styles['comparePane']} data-testid="compare-pane">
      <figcaption className={styles['compareLabel']}>{label}</figcaption>
      {d.media === null ? (
        <span className={styles['note']}>{`This take is ${d.take.status}.`}</span>
      ) : d.media.kind === 'image' ? (
        <img className={styles['media']} src={url(projectId, d.media.assetId)} alt={label} />
      ) : (
        <video
          className={styles['media']}
          ref={self}
          src={url(projectId, d.media.assetId)}
          controls
          preload="metadata"
          aria-label={`${label} player`}
          onPlay={sync(self, other)}
          onPause={sync(self, other)}
          onSeeked={sync(self, other)}
        />
      )}
    </figure>
  );
  return (
    <section className={styles['compare']} aria-label="Compare takes" data-testid="take-compare">
      <div className={styles['compareBody']}>
        {pane(current, `v${current.take.number} (current)`, a, b)}
        {pane(next, `v${next.take.number} (new)`, b, a)}
      </div>
      <div className={styles['compareActions']}>
        {error !== null ? <span className={styles['error']} role="alert">{error}</span> : null}
        <Button onClick={onKeep}>Keep previous</Button>
        <Button variant="primary" disabled={busy} onClick={onAccept}>
          Accept
        </Button>
      </div>
    </section>
  );
}
