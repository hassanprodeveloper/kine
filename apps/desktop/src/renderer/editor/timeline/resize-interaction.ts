// Trim pointer session (E3-T03b, A-E3-11): press a clip edge, drag with live preview, snap, commit one trim on release, cancel on Escape.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/controllers/resize-controller.ts, reduced to one dragged edge (the clamp is the E3-T03a trim command, run on a copy).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, TICKS_PER_SECOND, type EditorFps, type EditorProject } from '@kine/schema';
import type { EditContext } from '../commands/types';
import { allElements } from '../store/selectors';
import { BASE_PX_PER_SECOND } from './geometry';
import type { ResizeSide } from './group-resize/types';
import { trimCommand } from './ops/trim';
import { buildSnapPoints } from './snapping/build';
import { resolveSnap } from './snapping/resolve';
import { elementEdgeSnapPoints, markerSnapPoints, playheadSnapPoints } from './snapping/sources';
import { snapThresholdTicks } from './snapping/threshold';

export interface ResizePreview {
  id: string;
  side: ResizeSide;
  /** The dragged clip's edges while dragging, in ticks. */
  startTime: number;
  duration: number;
  /** The clamped, frame-aligned edge delta the release commits. */
  deltaTime: number;
  /** The snapped time in ticks, or null when nothing snapped. */
  snapTime: number | null;
}

export interface ResizeHost {
  project(): EditorProject;
  fps(): EditorFps;
  zoom(): number;
  playhead(): number;
  snapping(): boolean;
  selectedIds(): readonly string[];
  select(id: string): void;
  trim(ids: readonly string[], side: ResizeSide, deltaTime: number): void;
  preview(p: ResizePreview | null): void;
}

/** The clamped, snapped result of dragging one edge by `dxPx`; `null` when the element cannot be trimmed. Pure. */
export function resolveResize(args: { project: EditorProject; fps: EditorFps; zoom: number; playhead: number; snapping: boolean; id: string; side: ResizeSide; dxPx: number }): ResizePreview | null {
  const { project, fps, zoom, id, side } = args;
  const el = allElements(project).find((e) => e.id === id);
  if (el === undefined || el.type === 'placeholder') return null;
  const edge = side === 'left' ? el.startTime : el.startTime + el.duration;
  let delta = (args.dxPx / (BASE_PX_PER_SECOND * zoom)) * TICKS_PER_SECOND;
  let snapTime: number | null = null;
  if (args.snapping) {
    const points = buildSnapPoints([() => elementEdgeSnapPoints(project, new Set([id])), () => playheadSnapPoints(args.playhead), () => markerSnapPoints(project)]);
    const s = resolveSnap({ targetTime: edge + delta, points, maxDistance: snapThresholdTicks(zoom) });
    if (s.snapPoint) {
      delta = s.snappedTime - edge;
      snapTime = s.snapPoint.time;
    }
  }
  const ctx: EditContext = { fps, currentTime: args.playhead, selectedIds: [id] };
  const r = trimCommand({ ids: [id], side, deltaTime: snapToFrame(delta, fps) }).apply(project, ctx);
  const next = r === null ? el : allElements(r.project).find((e) => e.id === id) ?? el;
  const committed = side === 'left' ? next.startTime - el.startTime : next.startTime + next.duration - edge;
  // A snap that the clamp moved away from is not a snap.
  const shown = snapTime !== null && edge + committed !== snapTime ? null : snapTime;
  return { id, side, startTime: next.startTime, duration: next.duration, deltaTime: committed, snapTime: shown };
}

export class ResizeInteraction {
  private session: { id: string; side: ResizeSide; x: number; last: ResizePreview | null } | null = null;

  constructor(private readonly host: ResizeHost) {}

  get active(): boolean {
    return this.session !== null;
  }

  down(clientX: number, id: string, side: ResizeSide): void {
    if (!this.host.selectedIds().includes(id)) this.host.select(id);
    this.session = { id, side, x: clientX, last: null };
  }

  move(clientX: number): void {
    const s = this.session;
    if (s === null) return;
    const p = resolveResize({ project: this.host.project(), fps: this.host.fps(), zoom: this.host.zoom(), playhead: this.host.playhead(), snapping: this.host.snapping(), id: s.id, side: s.side, dxPx: clientX - s.x });
    s.last = p;
    this.host.preview(p);
  }

  /** Commits one trim; a press without movement does nothing. The trim applies to the whole selection when the dragged clip is in it. */
  up(): void {
    const s = this.session;
    this.session = null;
    if (s === null) return;
    this.host.preview(null);
    if (s.last === null || s.last.deltaTime === 0) return;
    const sel = this.host.selectedIds();
    this.host.trim(sel.includes(s.id) ? sel : [s.id], s.side, s.last.deltaTime);
  }

  cancel(): void {
    const had = this.session !== null;
    this.session = null;
    if (had) this.host.preview(null);
  }
}
