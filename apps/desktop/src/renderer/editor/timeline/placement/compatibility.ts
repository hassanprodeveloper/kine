// Element/track compatibility (E3-T02a, A-E3-8).
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/placement/compatibility.ts (rules follow the Kine schema (editor.ts superRefine) instead of upstream's element→track-type map).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { ElementKind, TrackKind } from './types';

/** Main takes video/image/placeholder, overlay anything but audio/placeholder, audio takes audio. */
export function canElementGoOnTrack(element: ElementKind, track: TrackKind): boolean {
  if (track === 'main') return element === 'video' || element === 'image' || element === 'placeholder';
  if (track === 'overlay') return element !== 'audio' && element !== 'placeholder';
  return element === 'audio';
}

/** The kind of new track an element needs when no existing one fits (never main). */
export function newTrackKindFor(element: ElementKind): 'overlay' | 'audio' {
  return element === 'audio' ? 'audio' : 'overlay';
}
