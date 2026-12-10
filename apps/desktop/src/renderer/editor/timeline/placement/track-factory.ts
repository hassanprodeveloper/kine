// Track factory (E3-T02a, A-E3-8).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/placement/track-factory.ts (ids overlay-<n>/audio-<n>, names Overlay n/Audio n with the smallest unused n).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorProject, EditorTrack } from '@kine/schema';

/** Smallest unused n for the kind. `reserved` holds ids already planned but not yet in the project. */
export function nextTrackNumber(project: EditorProject, kind: 'overlay' | 'audio', reserved: readonly string[] = []): number {
  const used = new Set<string>([...project.tracks.overlay, ...project.tracks.audio].map((t) => t.id).concat(reserved));
  let n = 1;
  while (used.has(`${kind}-${n}`)) n++;
  return n;
}

export function buildEmptyTrack(kind: 'overlay' | 'audio', project: EditorProject, reserved: readonly string[] = []): EditorTrack {
  const n = nextTrackNumber(project, kind, reserved);
  return { id: `${kind}-${n}`, name: `${kind === 'overlay' ? 'Overlay' : 'Audio'} ${n}`, muted: false, hidden: false, elements: [] };
}
