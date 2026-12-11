// Insert an overlay element (E6-T02, A-E6-7).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/creation.ts (DEFAULT_NEW_ELEMENT_DURATION, text element defaults) and the placement call of the add-element command.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultTextStyle, identityTransform, snapToFrame, TICKS_PER_SECOND, type EditorElement, type EditorProject } from '@kine/schema';
import type { Command } from '../commands/types';
import { buildEmptyTrack } from '../timeline/placement/track-factory';
import { resolveTrackPlacement } from '../timeline/placement/resolve';

/** Upstream `DEFAULT_NEW_ELEMENT_DURATION` (5 s). */
export const DEFAULT_NEW_ELEMENT_DURATION = 5 * TICKS_PER_SECOND;

/** An element before placement: id, name, start, duration and origin are set by the command. */
export type NewOverlay = Extract<EditorElement, { type: 'text' }>;

/** First line of the content, at most 40 characters (A-E6-7 name rule). */
export function nameFromContent(content: string): string {
  return (content.split('\n')[0] ?? '').slice(0, 40);
}

export function textElement(content = 'Default text'): NewOverlay {
  return {
    type: 'text',
    id: '',
    name: nameFromContent(content),
    startTime: 0,
    duration: DEFAULT_NEW_ELEMENT_DURATION,
    trimStart: 0,
    trimEnd: 0,
    hidden: false,
    origin: 'user',
    content,
    style: defaultTextStyle(),
    transform: identityTransform(),
    opacity: 1,
  };
}

function nextId(project: EditorProject, type: string): string {
  const used = new Set([project.tracks.main, ...project.tracks.overlay, ...project.tracks.audio].flatMap((t) => t.elements.map((e) => e.id)));
  let n = 1;
  while (used.has(`${type}-${n}`)) n++;
  return `${type}-${n}`;
}

/** One undoable insert at the frame-snapped playhead; overlay index 0 when free, else a new top track. */
export function insertOverlayCommand(element: NewOverlay): Command {
  return {
    label: `Add ${element.type}`,
    apply(project, ctx) {
      const next = structuredClone(project);
      const startTime = snapToFrame(ctx.currentTime, ctx.fps);
      const id = nextId(next, element.type);
      const placed: EditorElement = { ...structuredClone(element), id, startTime, duration: DEFAULT_NEW_ELEMENT_DURATION, origin: 'user' };
      const result = resolveTrackPlacement({
        project: next,
        element: element.type,
        timeSpans: [{ startTime, duration: DEFAULT_NEW_ELEMENT_DURATION }],
        strategy: { type: 'preferIndex', trackIndex: 0, hoverDirection: 'above' },
      });
      const existing = result?.kind === 'existingTrack' ? next.tracks.overlay.find((t) => t.id === result.trackId) : undefined;
      if (existing !== undefined) {
        existing.elements.push(placed);
      } else {
        const track = buildEmptyTrack('overlay', next);
        track.elements.push(placed);
        next.tracks.overlay.unshift(track);
      }
      return { project: next, targets: [id], selection: [id] };
    },
  };
}
