// Keyframe drag maths (E7-T04b). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/controllers/keyframe-drag-controller.ts, reduced to the pure part: the pointer delta becomes a frame-snapped, clamped time that snaps to the playhead.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, type EditorFps } from '@kine/schema';

/** Upstream drag threshold. */
export const KEYFRAME_DRAG_THRESHOLD_PX = 4;
/** A key within this many px of the playhead snaps to it. */
export const KEYFRAME_SNAP_PX = 8;

export interface KeyframeDragInput {
  /** Ticks from the element start where the drag began. */
  startTime: number;
  deltaPx: number;
  pxPerTick: number;
  fps: EditorFps;
  /** Element duration, ticks. */
  duration: number;
  /** The playhead in ticks from the element start, or null when snapping is off. */
  playhead: number | null;
}

/** The dragged key's new time: frame-snapped, clamped to the element, snapped to the playhead when close. */
export function dragKeyframeTime({ startTime, deltaPx, pxPerTick, fps, duration, playhead }: KeyframeDragInput): number {
  const raw = startTime + (pxPerTick > 0 ? deltaPx / pxPerTick : 0);
  let time = Math.min(duration, Math.max(0, snapToFrame(raw, fps)));
  if (playhead !== null && playhead >= 0 && playhead <= duration && pxPerTick > 0 && Math.abs(time - playhead) * pxPerTick <= KEYFRAME_SNAP_PX) time = snapToFrame(playhead, fps);
  return time;
}
