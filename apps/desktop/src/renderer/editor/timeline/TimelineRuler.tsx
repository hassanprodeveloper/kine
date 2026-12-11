// Ruler (E1-T03): timecode labels, ticks and scene flags. Rebuilt from upstream timeline-ruler and timeline-tick on tokens; press or drag seeks.
import type { EditorFps, EditorProject } from '@kine/schema';
import { TICKS_PER_SECOND, formatTimecode } from '@kine/schema';
import { useMemo, type PointerEvent as ReactPointerEvent } from 'react';
import { Flag } from 'lucide-react';
import { IconButton } from '../../ui/kit';
import styles from './Timeline.module.css';
import { pxPerSecond, rulerConfig, timeToX } from './geometry';
import { TICK_LABEL_WIDTH_PX } from './layout';
import type { SeekController } from './seek-controller';

export interface TimelineRulerProps {
  zoom: number;
  fps: EditorFps;
  /** Ticks. */
  duration: number;
  markers: readonly EditorProject['markers'][number][];
  /** User markers (`sceneId: null`): flag buttons; press seeks (A-E3-14). */
  userMarkers: readonly EditorProject['markers'][number][];
  onSeekTo(time: number): void;
  /** Pixel window to draw (scroll position and viewport, with overscan). */
  from: number;
  to: number;
  seek: SeekController;
  width: number;
}

export function TimelineRuler({ zoom, fps, duration, markers, userMarkers, onSeekTo, from, to, seek, width }: TimelineRulerProps) {
  const ticks = useMemo(() => {
    const { labelIntervalSeconds, tickIntervalSeconds } = rulerConfig(zoom, fps);
    const pps = pxPerSecond(zoom);
    const endSeconds = duration / TICKS_PER_SECOND;
    const first = Math.max(0, Math.floor(from / pps / tickIntervalSeconds));
    const last = Math.min(Math.floor(endSeconds / tickIntervalSeconds), Math.ceil(to / pps / tickIntervalSeconds));
    const labelEvery = Math.round(labelIntervalSeconds / tickIntervalSeconds);
    const out: { i: number; x: number; ticks: number; major: boolean }[] = [];
    for (let i = first; i <= last; i++) {
      const ticks = Math.round(i * tickIntervalSeconds * fps) * (TICKS_PER_SECOND / fps);
      out.push({ i, x: timeToX(ticks, zoom), ticks, major: i % labelEvery === 0 });
    }
    return out;
  }, [zoom, fps, duration, from, to]);

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    seek.down(e.clientX, e.button);
  };

  return (
    <div
      role="group"
      aria-label="Ruler"
      data-testid="timeline-ruler"
      className={`${styles.lane} ${styles.ruler}`}
      style={{ width }}
      onPointerDown={down}
      onPointerMove={(e) => seek.move(e.clientX)}
      onPointerUp={() => seek.up()}
      onPointerCancel={() => seek.up()}
    >
      {ticks.map((t) => (
        <span key={t.i} aria-hidden>
          <span className={styles.tick} data-major={t.major || undefined} style={{ left: t.x }} />
          {t.major && t.x + TICK_LABEL_WIDTH_PX <= width ? (
            <span className={styles.tickLabel} style={{ left: t.x }}>
              {formatTimecode(t.ticks, fps)}
            </span>
          ) : null}
        </span>
      ))}
      {markers.map((m) => (
        <span key={m.id} aria-hidden className={styles.flag} data-testid="timeline-flag" style={{ left: timeToX(m.time, zoom) }} />
      ))}
      {userMarkers.map((m) => (
        <IconButton
          key={m.id}
          icon={Flag}
          size="sm"
          className={styles.marker}
          data-testid="timeline-marker"
          data-marker-id={m.id}
          aria-label={`${m.label}, ${formatTimecode(m.time, fps)}`}
          style={{ left: timeToX(m.time, zoom) }}
          onPointerDown={(e) => e.stopPropagation()}
          onPress={() => onSeekTo(m.time)}
        />
      ))}
    </div>
  );
}
