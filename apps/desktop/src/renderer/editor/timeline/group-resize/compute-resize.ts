// Group resize maths (E3-T03a, A-E3-11).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/group-resize/compute-resize.ts (one shared delta clamped by every member; retime dropped).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, ticksPerFrame, type EditorFps } from '@kine/schema';
import type { GroupResizeResult, ResizeMember, ResizeSide, ResizeUpdate } from './types';

/** Video and audio have a source; image and text have none. */
const hasSource = (m: ResizeMember) => m.type === 'video' || m.type === 'audio';

/** Allowed range of the edge delta for one member (positive moves the edge right on both sides). */
function bounds(m: ResizeMember, side: ResizeSide, frame: number): { lo: number; hi: number } {
  if (side === 'left') {
    let lo = -(m.startTime - Math.max(0, m.leftNeighborBound ?? 0));
    if (hasSource(m)) lo = Math.max(lo, -m.trimStart / (m.rate ?? 1));
    return { lo, hi: m.duration - frame };
  }
  let hi = Infinity;
  if (hasSource(m)) hi = m.trimEnd / (m.rate ?? 1);
  if (m.rightNeighborBound !== null) hi = Math.min(hi, m.rightNeighborBound - (m.startTime + m.duration));
  return { lo: -(m.duration - frame), hi };
}

export function computeGroupResize({ members, side, deltaTime, fps }: { members: readonly ResizeMember[]; side: ResizeSide; deltaTime: number; fps: EditorFps }): GroupResizeResult {
  const frame = ticksPerFrame(fps);
  let lo = -Infinity;
  let hi = Infinity;
  for (const m of members) {
    const b = bounds(m, side, frame);
    lo = Math.max(lo, b.lo);
    hi = Math.min(hi, b.hi);
  }
  // Round the bounds inward to whole frames so the clamped delta stays frame-aligned.
  const loA = Number.isFinite(lo) ? Math.ceil(lo / frame) * frame : lo;
  const hiA = Number.isFinite(hi) ? Math.floor(hi / frame) * frame : hi;
  const delta = loA > hiA ? 0 : Math.min(hiA, Math.max(loA, snapToFrame(deltaTime, fps)));
  const updates: ResizeUpdate[] = members.map((m) => {
    const src = hasSource(m);
    const srcDelta = Math.round(delta * (m.rate ?? 1)); // timeline ticks → source ticks
    return side === 'left'
      ? { id: m.id, startTime: m.startTime + delta, duration: m.duration - delta, trimStart: src ? m.trimStart + srcDelta : m.trimStart, trimEnd: m.trimEnd }
      : { id: m.id, startTime: m.startTime, duration: m.duration + delta, trimStart: m.trimStart, trimEnd: src ? m.trimEnd - srcDelta : m.trimEnd };
  });
  return { deltaTime: delta === 0 ? 0 : delta, updates };
}
