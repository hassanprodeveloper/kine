import { describe, expect, it } from 'vitest';
import { createDraftBatcher, sceneLabel } from './notify';

function rig(windowMs = 60_000) {
  const pending: { cb: () => void; at: number }[] = [];
  let t = 0;
  const flushed: [string, number][] = [];
  const b = createDraftBatcher({
    windowMs,
    timers: { setTimeout: (cb, ms) => (pending.push({ cb, at: t + ms }), pending.at(-1)), clearTimeout: () => undefined },
    flush: (scene, count) => flushed.push([scene, count]),
  });
  const advance = (ms: number) => {
    t += ms;
    for (const p of pending.splice(0).filter((x) => x.at <= t || (pending.push(x), false))) p.cb();
  };
  return { b, flushed, advance };
}

describe('draft batcher', () => {
  it('eight drafts of one scene inside the window raise one batch with the count', () => {
    const { b, flushed, advance } = rig();
    for (let i = 0; i < 8; i++) b.add('s12');
    advance(60_000);
    expect(flushed).toEqual([['s12', 8]]);
  });
  it('drafts in two windows raise two; scenes batch apart', () => {
    const { b, flushed, advance } = rig();
    b.add('s1');
    b.add('s2');
    advance(60_000);
    b.add('s1');
    advance(60_000);
    expect(flushed).toEqual([['s1', 1], ['s2', 1], ['s1', 1]]);
  });
  it('labels a scene from its folder name', () => {
    expect(sceneLabel('S012_rooftop')).toBe('Scene 12');
    expect(sceneLabel('odd')).toBe('Scene');
  });
});
