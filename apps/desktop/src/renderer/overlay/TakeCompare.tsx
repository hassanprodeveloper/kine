// DL-99 (5): two takes side by side. Images sit next to each other; videos are two players kept in sync (play, pause and seek on one
// drive the other). "Accept" selects the new take, "Keep previous" closes. Media is `app-media://` by asset id, never a path.
import { useRef, useState, type SyntheticEvent } from 'react';
import type { TakeDetailResult } from '@kine/schema';
import { Button, PlayerBar, Select, SelectItem } from '../ui/kit';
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

/** Reject reasons of 02 §3 `take.reject_reason`; `voice` is the one V14-T04 adds to the overlay. */
export const REJECT_REASONS = [
  ['face', 'Face'],
  ['action', 'Action'],
  ['camera', 'Camera'],
  ['lighting', 'Lighting'],
  ['voice', 'Voice'],
  ['other', 'Other'],
] as const;
export type RejectReason = (typeof REJECT_REASONS)[number][0];

/** Plays `which` from the start and stops the other, so reference and take are heard one after the other (A/B). */
export function playOnly(which: 'a' | 'b', a: SyncPlayer, b: SyncPlayer): void {
  const [on, off] = which === 'a' ? [a, b] : [b, a];
  off.pause();
  on.currentTime = 0;
  void Promise.resolve(on.play()).catch(() => undefined);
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
  /** The speaking character's voice reference asset (V14-T04): shows the voice A/B (reference against the new take's audio). */
  voiceRefAssetId?: string;
  /** Rejects the new take with a reason (A-V14-T04-3). */
  onReject?(reason: RejectReason): void;
}

const url = (projectId: string, assetId: string): string => `app-media://p/${projectId}/${assetId}?v=original`;

export default function TakeCompare({ projectId, next, current, onAccept, onKeep, busy = false, error = null, voiceRefAssetId, onReject }: TakeCompareProps) {
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const refAudio = useRef<HTMLAudioElement>(null);
  const takeAudio = useRef<HTMLAudioElement>(null);
  const [reason, setReason] = useState<RejectReason>('voice');
  const sync = (from: typeof a, to: typeof b) => (e: SyntheticEvent<HTMLVideoElement>) => {
    const type = e.type === 'seeked' || e.type === 'play' || e.type === 'pause' ? e.type : null;
    if (type !== null && from.current !== null && to.current !== null) mirror(type, from.current, to.current);
  };
  const pane = (d: TakeDetailResult, label: string, self: typeof a, other: typeof b) => (
    <figure className={styles['comparePane']} data-testid="compare-pane">
      <figcaption className={`${styles['compareLabel']} caption caption`}>{label}</figcaption>
      {d.media === null ? (
        <span className={`${styles['note']} caption caption`}>{`This take is ${d.take.status}.`}</span>
      ) : d.media.kind === 'image' ? (
        <img className={styles['media']} src={url(projectId, d.media.assetId)} alt={label} />
      ) : (
        <>
          <video
            className={styles['media']}
            ref={self}
            src={url(projectId, d.media.assetId)}
            preload="metadata"
            aria-label={`${label} player`}
            onPlay={sync(self, other)}
            onPause={sync(self, other)}
            onSeeked={sync(self, other)}
          />
          <PlayerBar videoRef={self} className={styles['comparePlayer']} />
        </>
      )}
    </figure>
  );
  return (
    <section className={styles['compare']} aria-label="Compare takes" data-testid="take-compare">
      <div className={styles['compareBody']}>
        {pane(current, `v${current.take.number} (current)`, a, b)}
        {pane(next, `v${next.take.number} (new)`, b, a)}
      </div>
      {voiceRefAssetId !== undefined && next.media !== null ? (
        <div className={styles['compareActions']} data-testid="voice-compare">
          <audio ref={refAudio} src={url(projectId, voiceRefAssetId)} preload="metadata" aria-label="Voice reference audio" />
          <audio ref={takeAudio} src={url(projectId, next.media.assetId)} preload="metadata" aria-label="Take audio" />
          <Button onPress={() => refAudio.current !== null && takeAudio.current !== null && playOnly('a', refAudio.current, takeAudio.current)}>Play reference</Button>
          <Button onPress={() => refAudio.current !== null && takeAudio.current !== null && playOnly('b', refAudio.current, takeAudio.current)}>Play take</Button>
        </div>
      ) : null}
      <div className={styles['compareActions']}>
        {onReject !== undefined ? (
          <>
            <Select aria-label="Reject reason" selectedKey={reason} onSelectionChange={(k) => setReason(String(k) as RejectReason)}>
              {REJECT_REASONS.map(([value, label]) => (
                <SelectItem key={value} id={value}>
                  {label}
                </SelectItem>
              ))}
            </Select>
            <Button isDisabled={busy} onPress={() => onReject(reason)}>
              Reject
            </Button>
          </>
        ) : null}
        {error !== null ? <span className={`${styles['error']} caption caption`} role="alert">{error}</span> : null}
        <Button onPress={onKeep}>Keep previous</Button>
        <Button variant="primary" isDisabled={busy} onPress={onAccept}>
          Accept
        </Button>
      </div>
    </section>
  );
}
