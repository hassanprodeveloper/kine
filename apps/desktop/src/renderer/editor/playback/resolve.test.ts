import { emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { clipAt, nextClip } from './resolve';

const F = 5000; // ticks per frame at 24 fps
const clip = (id: string, startTime: number, duration: number, trimStart = 0): EditorElement => ({
  id, name: id, type: 'video', assetId: `a-${id}`, startTime, duration, trimStart, trimEnd: 0, hidden: false, origin: 'auto', muted: false, source: null,
});
function film(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [clip('c1', 0, 48 * F), clip('c2', 48 * F, 24 * F, 10 * F)];
  return p;
}

describe('clipAt', () => {
  it('resolves time 0 to the first clip', () => {
    expect(clipAt(film(), 0)).toMatchObject({ element: { id: 'c1' }, sourceTime: 0 });
  });
  it('gives the boundary to the later clip', () => {
    expect(clipAt(film(), 48 * F)).toMatchObject({ element: { id: 'c2' }, sourceTime: 10 * F });
    expect(clipAt(film(), 47 * F)).toMatchObject({ element: { id: 'c1' }, sourceTime: 47 * F });
  });
  it('resolves the last frame and not the end', () => {
    expect(clipAt(film(), 71 * F)?.element.id).toBe('c2');
    expect(clipAt(film(), 72 * F)).toBeNull();
    expect(clipAt(film(), 99 * F)).toBeNull();
  });
  it('rate 2: the source advances twice as fast', () => {
    const p = emptyEditorProject();
    p.tracks.main.elements = [{ ...clip('r', 0, 24 * F, 5 * F), retime: { rate: 2 } } as EditorElement];
    expect(clipAt(p, 4 * F)?.sourceTime).toBe(13 * F);
  });
  it('seek into clip 2: sourceTime = trimStart + t - startTime', () => {
    expect(clipAt(film(), 50 * F)?.sourceTime).toBe(10 * F + 2 * F);
  });
  it('skips hidden clips and empty projects', () => {
    const p = film();
    p.tracks.main.elements[0]!.hidden = true;
    expect(clipAt(p, 0)).toBeNull();
    expect(clipAt(emptyEditorProject(), 0)).toBeNull();
  });
});

describe('nextClip', () => {
  it('is the clip that starts after t', () => {
    expect(nextClip(film(), 0)?.id).toBe('c2');
    expect(nextClip(film(), 48 * F)).toBeNull();
  });
});

describe('layering (A-E3-13)', () => {
  const overlay = (hidden = false) => ({ id: 'overlay-1', name: 'Overlay 1', muted: false, hidden, elements: [clip('o1', 10 * F, 20 * F)] });
  it('picks the overlay over main and falls back to main outside it', () => {
    const p = film();
    p.tracks.overlay = [overlay()];
    expect(clipAt(p, 20 * F)).toMatchObject({ element: { id: 'o1' }, track: { id: 'overlay-1' }, sourceTime: 10 * F });
    expect(clipAt(p, 5 * F)?.element.id).toBe('c1');
    expect(clipAt(p, 30 * F)?.element.id).toBe('c1');
  });
  it('index 0 is on top', () => {
    const p = film();
    p.tracks.overlay = [{ ...overlay(), id: 'overlay-2', elements: [clip('top', 0, 48 * F)] }, overlay()];
    expect(clipAt(p, 20 * F)?.element.id).toBe('top');
  });
  it('a hidden overlay track falls through to main; a hidden main element is skipped', () => {
    const p = film();
    p.tracks.overlay = [overlay(true)];
    expect(clipAt(p, 20 * F)?.element.id).toBe('c1');
    p.tracks.main.elements[0]!.hidden = true;
    expect(clipAt(p, 20 * F)).toBeNull();
  });
  it('nextClip looks across visible tracks', () => {
    const p = film();
    p.tracks.overlay = [overlay()];
    expect(nextClip(p, 0)?.id).toBe('o1');
    p.tracks.overlay[0]!.hidden = true;
    expect(nextClip(p, 0)?.id).toBe('c2');
  });
});
