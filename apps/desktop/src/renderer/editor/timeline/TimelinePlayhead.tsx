// Playhead (E1-T03): a 1 px line at `currentTime`. Rebuilt from upstream timeline-playhead (read-only; dragging belongs to E3).
import styles from './Timeline.module.css';
import { timeToX } from './geometry';

export function TimelinePlayhead({ time, zoom, offset }: { time: number; zoom: number; offset: number }) {
  return <div aria-hidden data-testid="timeline-playhead" data-time={time} className={styles.playhead} style={{ left: offset + timeToX(time, zoom) }} />;
}
