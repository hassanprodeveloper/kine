// Element pointer session (E3-T02b, A-E3-7, A-E3-8): press, drag with a 4 px threshold, snap, drop as one move command.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/controllers/{element-interaction,drag-drop}-controller.ts and drag-utils.ts, reduced to element moves (no resize, no external drops, no ripple).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { snapToFrame, TICKS_PER_SECOND, type EditorFps, type EditorProject } from '@kine/schema';
import type { Command } from '../commands/types';
import { allElements } from '../store/selectors';
import { BASE_PX_PER_SECOND } from './geometry';
import { buildMoveGroup } from './group-move/build-group';
import { snapGroupEdges } from './group-move/snap';
import { moveCommand } from './ops/move';
import type { SnapPoint } from './snapping/types';

/** Upstream drag-utils.ts DRAG_THRESHOLD_PX. */
export const DRAG_THRESHOLD_PX = 4;

export interface Modifiers {
  shift: boolean;
  meta: boolean;
  ctrl: boolean;
}

export interface DragPreview {
  /** The clips that follow the pointer. */
  ids: readonly string[];
  /** CSS translate in px. */
  offsetX: number;
  offsetY: number;
  /** Display index of the target track: below 0 is a new overlay track at the top. */
  targetTrackIndex: number;
  /** The snapped time in ticks, or null when nothing snapped. */
  snapTime: number | null;
}

export interface InteractionHost {
  project(): EditorProject;
  fps(): EditorFps;
  zoom(): number;
  playhead(): number;
  snapping(): boolean;
  selectedIds(): readonly string[];
  /** Display index of the track row under the pointer; -1 above the first row, the row count below the last. */
  trackIndexAt(clientY: number): number;
  select(id: string, mode: 'replace' | 'toggle'): void;
  execute(cmd: Command): void;
  preview(p: DragPreview | null): void;
}

const isToggle = (m: Modifiers) => m.shift || m.meta || m.ctrl;

export class ElementInteraction {
  private session: { id: string; x: number; y: number; mods: Modifiers; dragging: boolean; ids: readonly string[]; last: (DragPreview & { startTime: number }) | null } | null = null;

  constructor(private readonly host: InteractionHost) {}

  get active(): boolean {
    return this.session !== null;
  }

  get dragging(): boolean {
    return this.session?.dragging === true;
  }

  down(clientX: number, clientY: number, elementId: string, mods: Modifiers): void {
    this.session = { id: elementId, x: clientX, y: clientY, mods, dragging: false, ids: [], last: null };
  }

  move(clientX: number, clientY: number): void {
    const s = this.session;
    if (s === null) return;
    if (!s.dragging) {
      if (Math.hypot(clientX - s.x, clientY - s.y) < DRAG_THRESHOLD_PX) return;
      const sel = this.host.selectedIds();
      if (!sel.includes(s.id)) this.host.select(s.id, isToggle(s.mods) ? 'toggle' : 'replace');
      const next = sel.includes(s.id) ? sel : isToggle(s.mods) ? [...sel, s.id] : [s.id];
      s.ids = next;
      s.dragging = true;
    }
    const project = this.host.project();
    const anchor = allElements(project).find((e) => e.id === s.id);
    const group = anchor === undefined || anchor.type === 'placeholder' ? null : buildMoveGroup({ project, ids: s.ids.filter((id) => allElements(project).some((e) => e.id === id && e.type !== 'placeholder')), anchorId: s.id });
    if (anchor === undefined || group === null) {
      s.last = null;
      this.host.preview(null);
      return;
    }
    const zoom = this.host.zoom();
    const fps = this.host.fps();
    const dxTicks = ((clientX - s.x) / (BASE_PX_PER_SECOND * zoom)) * TICKS_PER_SECOND;
    const minStart = Math.max(...group.members.map((m) => -m.timeOffset), 0);
    let start = snapToFrame(Math.max(anchor.startTime + dxTicks, minStart), fps);
    let snapPoint: SnapPoint | null = null;
    if (this.host.snapping()) {
      const r = snapGroupEdges({ group, anchorStartTime: start, project, playheadTime: this.host.playhead(), zoom });
      if (r.snapPoint !== null) {
        start = snapToFrame(Math.max(r.snappedAnchorStartTime, minStart), fps);
        snapPoint = r.snapPoint;
      }
    }
    const p = {
      ids: group.members.map((m) => m.elementId),
      offsetX: ((start - anchor.startTime) / TICKS_PER_SECOND) * BASE_PX_PER_SECOND * zoom,
      offsetY: clientY - s.y,
      targetTrackIndex: this.host.trackIndexAt(clientY),
      snapTime: snapPoint === null ? null : snapPoint.time,
      startTime: start,
    };
    s.last = p;
    this.host.preview(p);
  }

  /** A press without a drag selects; a drag drops one move command. */
  up(): void {
    const s = this.session;
    this.session = null;
    if (s === null) return;
    if (!s.dragging) {
      this.host.select(s.id, isToggle(s.mods) ? 'toggle' : 'replace');
      return;
    }
    this.host.preview(null);
    if (s.last === null) return;
    this.host.execute(moveCommand({ ids: s.last.ids, anchorId: s.id, targetTrackIndex: s.last.targetTrackIndex, startTime: s.last.startTime }));
  }

  /** Escape or a lost pointer: no command, no selection change after the threshold. */
  cancel(): void {
    const had = this.session?.dragging === true;
    this.session = null;
    if (had) this.host.preview(null);
  }
}
