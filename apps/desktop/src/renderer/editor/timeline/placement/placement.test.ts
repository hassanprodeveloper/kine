// Tests for the ported placement modules (E3-T02a, A-E3-8). Upstream: apps/web/src/timeline/placement/*.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { canElementGoOnTrack } from './compatibility';
import { enforceMainTrackStart } from './main-track';
import { canPlaceTimeSpansOnTrack } from './overlap';
import { resolveTrackPlacement } from './resolve';
import { buildEmptyTrack } from './track-factory';

const el = (id: string, startTime: number, duration: number, type: 'image' | 'audio' = 'image'): EditorElement =>
  type === 'audio'
    ? { id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', type, assetId: 'x', muted: false }
    : { id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', type, assetId: 'x' };

function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [el('m1', 1000, 1000)];
  p.tracks.overlay = [{ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden: false, elements: [el('o1', 0, 500)] }];
  p.tracks.audio = [{ id: 'audio-1', name: 'Audio 1', muted: false, hidden: false, elements: [] }];
  return p;
}

describe('placement (A-E3-8)', () => {
  it('type rules per track', () => {
    expect(canElementGoOnTrack('video', 'main')).toBe(true);
    expect(canElementGoOnTrack('placeholder', 'main')).toBe(true);
    expect(canElementGoOnTrack('text', 'main')).toBe(false);
    expect(canElementGoOnTrack('audio', 'main')).toBe(false);
    expect(canElementGoOnTrack('text', 'overlay')).toBe(true);
    expect(canElementGoOnTrack('audio', 'overlay')).toBe(false);
    expect(canElementGoOnTrack('placeholder', 'overlay')).toBe(false);
    expect(canElementGoOnTrack('audio', 'audio')).toBe(true);
    expect(canElementGoOnTrack('video', 'audio')).toBe(false);
  });
  it('refuses overlap, allows touching and self-overlap', () => {
    const t = { elements: [el('a', 100, 100)] };
    expect(canPlaceTimeSpansOnTrack(t, [{ startTime: 150, duration: 100 }])).toBe(false);
    expect(canPlaceTimeSpansOnTrack(t, [{ startTime: 200, duration: 100 }])).toBe(true);
    expect(canPlaceTimeSpansOnTrack(t, [{ startTime: 150, duration: 100, excludeElementId: 'a' }])).toBe(true);
  });
  it('the earliest main element starts at 0', () => {
    const p = project();
    expect(enforceMainTrackStart({ project: p, targetTrackId: 'main', requestedStartTime: 500 })).toBe(0);
    expect(enforceMainTrackStart({ project: p, targetTrackId: 'main', requestedStartTime: 1500 })).toBe(1500);
    expect(enforceMainTrackStart({ project: p, targetTrackId: 'overlay-1', requestedStartTime: 500 })).toBe(500);
    expect(enforceMainTrackStart({ project: p, targetTrackId: 'main', requestedStartTime: 500, excludeElementId: 'm1' })).toBe(0);
  });
  it('track ids and names fill the smallest unused n', () => {
    const p = project();
    expect(buildEmptyTrack('overlay', p)).toMatchObject({ id: 'overlay-2', name: 'Overlay 2', elements: [] });
    expect(buildEmptyTrack('audio', p, ['audio-2'])).toMatchObject({ id: 'audio-3', name: 'Audio 3' });
    p.tracks.overlay[0]!.id = 'custom';
    expect(buildEmptyTrack('overlay', p).id).toBe('overlay-1');
  });
  it('resolves strategies', () => {
    const p = project();
    const span = [{ startTime: 100, duration: 100 }];
    expect(resolveTrackPlacement({ project: p, element: 'image', timeSpans: span, strategy: { type: 'explicit', trackId: 'audio-1' } })).toBeNull();
    expect(resolveTrackPlacement({ project: p, element: 'image', timeSpans: span, strategy: { type: 'explicit', trackId: 'main' } })).toMatchObject({ kind: 'existingTrack', trackId: 'main', adjustedStartTime: 0 });
    // preferred overlay is occupied at 0..500 -> new track above main
    expect(resolveTrackPlacement({ project: p, element: 'image', timeSpans: [{ startTime: 100, duration: 100 }], strategy: { type: 'preferIndex', trackIndex: 0, hoverDirection: 'above' } })).toMatchObject({ kind: 'newTrack', insertIndex: 0, trackKind: 'overlay' });
    expect(resolveTrackPlacement({ project: p, element: 'image', timeSpans: [{ startTime: 600, duration: 100 }], strategy: { type: 'aboveSource', sourceTrackIndex: 1 } })).toMatchObject({ kind: 'existingTrack', trackId: 'overlay-1' });
    expect(resolveTrackPlacement({ project: p, element: 'audio', timeSpans: span, strategy: { type: 'alwaysNew', position: 'default' } })).toMatchObject({ kind: 'newTrack', insertIndex: 3, trackKind: 'audio' });
    expect(resolveTrackPlacement({ project: p, element: 'image', timeSpans: [{ startTime: 600, duration: 100 }], strategy: { type: 'firstAvailable' } })).toMatchObject({ kind: 'existingTrack', trackId: 'overlay-1' });
  });
});
