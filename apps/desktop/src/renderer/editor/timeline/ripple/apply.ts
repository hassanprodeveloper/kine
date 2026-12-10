// Ripple apply (E3-T03a, A-E3-9).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/ripple/apply.ts (same idea over the Kine tracks shape; returns new tracks).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorElement, EditorProject, EditorTrack } from '@kine/schema';
import type { RippleAdjustment } from './diff';

type Tracks = EditorProject['tracks'];

export function applyRippleAdjustments(tracks: Tracks, adjustments: readonly RippleAdjustment[]): Tracks {
  if (adjustments.length === 0) return tracks;
  const byTrack = new Map<string, Map<string, number>>();
  for (const a of adjustments) byTrack.set(a.trackId, (byTrack.get(a.trackId) ?? new Map()).set(a.elementId, a.newStartTime));
  const update = (t: EditorTrack): EditorTrack => {
    const m = byTrack.get(t.id);
    if (!m) return t;
    const elements = t.elements.map((e): EditorElement => (m.has(e.id) ? ({ ...e, startTime: m.get(e.id)! } as EditorElement) : e));
    return { ...t, elements: elements.sort((a, b) => a.startTime - b.startTime) };
  };
  return { main: update(tracks.main), overlay: tracks.overlay.map(update), audio: tracks.audio.map(update) };
}
