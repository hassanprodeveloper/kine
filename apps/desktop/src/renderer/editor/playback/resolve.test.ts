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
