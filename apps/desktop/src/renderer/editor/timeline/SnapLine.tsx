// Snap line (E3-T02b, A-E3-7): a 1 px line across the tracks at the snapped time while a snapped drag runs.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/components/snap-indicator.tsx (Tailwind classes replaced by a token rule).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import styles from './Timeline.module.css';
import { timeToX } from './geometry';

export function SnapLine({ time, zoom, offset }: { time: number; zoom: number; offset: number }) {
  return <div aria-hidden data-testid="timeline-snap-line" data-time={time} className={styles.snapLine} style={{ left: offset + timeToX(time, zoom) }} />;
}
