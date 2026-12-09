import { emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { clipAt } from './resolve';
import { createClock } from './clock';

const F = 5000;
const clip = (id: string, startTime: number, duration: number): EditorElement => ({
  id, name: id, type: 'video', assetId: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', muted: false, source: null,
});

describe('clock', () => {
  it('advances with the audio time from the start anchor', () => {
    let now = 10;
    const c = createClock(() => now);
    c.start(3 * F);
    now = 11;
    expect(c.time()).toBe(3 * F + 120_000);
  });
  it('pause holds the time; resume continues from it', () => {
    let now = 0;
    const c = createClock(() => now);
    c.start(0);
    now = 0.5;
    c.pause();
    now = 5;
    expect(c.time()).toBe(60_000);
    c.start(c.time());
    now = 5.25;
    expect(c.time()).toBe(90_000);
  });
  it('seek while running re-anchors; while paused sets the time', () => {
    let now = 0;
    const c = createClock(() => now);
    c.seek(20 * F);
    expect(c.time()).toBe(20 * F);
    c.start(c.time());
    now = 1;
    c.seek(40 * F);
    now = 1.5;
    expect(c.time()).toBe(40 * F + 60_000);
  });
  it('stepping by 1/24 s across a boundary resolves a clip every step and switches exactly at the boundary', () => {
    const p: EditorProject = emptyEditorProject();
    p.tracks.main.elements = [clip('c1', 0, 48 * F), clip('c2', 48 * F, 24 * F)];
    let now = 0;
    const c = createClock(() => now);
    c.start(47 * F);
    for (let step = 0; step <= 2; step++) {
      now = step / 24;
      const t = c.time();
      const hit = clipAt(p, t);
      expect(hit).not.toBeNull();
      expect(hit!.element.id).toBe(t < 48 * F ? 'c1' : 'c2');
    }
    now = 1 / 24;
    expect(clipAt(p, c.time())!.element.id).toBe('c2');
  });
});
