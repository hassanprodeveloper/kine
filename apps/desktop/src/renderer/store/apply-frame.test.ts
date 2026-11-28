import type { Event } from '@kine/schema';
import { describe, expect, it, vi } from 'vitest';
import { applyFrame, applyReset } from './apply-frame';
import { createKineStore } from './index';

const ev = (type: string, entityId: string, data: unknown, seq = 1): Event => ({ seq, ts: 1, type, entityId, data });
const frame = (events: Event[], stream: 'app' | `project:${string}` = 'app', toSeq = 5) => ({
  stream,
  fromSeq: 1,
  toSeq,
  events,
});
const P = 'project:01JZZZZZZZZZZZZZZZZZZZZZZZ' as const;

describe('applyFrame', () => {
  it('calls set exactly once per frame', () => {
    const store = createKineStore();
    const spy = vi.spyOn(store, 'setState');
    applyFrame(store, frame([ev('node.upserted', 'n1', { x: 1 }), ev('node.upserted', 'n2', { x: 2 }), ev('scene.upserted', 's1', { slugline: 'a' })], P));
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('merges patches per id and keeps untouched identity', () => {
    const store = createKineStore();
    applyFrame(store, frame([ev('node.upserted', 'n1', { x: 1, y: 1 }), ev('node.upserted', 'n2', { x: 2 })], P, 2));
    const before = store.getState();
    applyFrame(store, frame([ev('node.upserted', 'n1', { x: 9 })], P, 3));
    const after = store.getState();
    expect(after.entities['nodes']?.['n1']).toEqual({ x: 9, y: 1 });
    expect(after.entities['nodes']?.['n2']).toBe(before.entities['nodes']?.['n2']);
    expect(after.entities['scenes']).toBe(before.entities['scenes']);
    expect(after.streams[P]).toBe(3);
  });

  it('removes entities on *.removed', () => {
    const store = createKineStore();
    applyFrame(store, frame([ev('node.upserted', 'n1', { x: 1 })], P));
    applyFrame(store, frame([ev('node.removed', 'n1', {})], P));
    expect(store.getState().entities['nodes']).toEqual({});
  });

  it('routes volatile progress only to progress', () => {
    const store = createKineStore();
    const before = store.getState();
    applyFrame(store, frame([ev('download.progress', 'a1', { assetId: 'a1', bytesDone: 1, bytesTotal: 2 }, 0)], P, 0));
    const after = store.getState();
    expect(after.progress['download.progress:a1']).toEqual({ assetId: 'a1', bytesDone: 1, bytesTotal: 2 });
    expect(after.entities).toBe(before.entities);
    expect(after.streams).toBe(before.streams);
  });

  it('applies app-stream llm.status to the app slice', () => {
    const store = createKineStore();
    applyFrame(store, frame([ev('llm.status', 'claude-cli', { backend: 'claude-cli', installed: true })]));
    expect(store.getState().app.llm).toEqual({ backend: 'claude-cli', installed: true });
  });

  it('applies app-stream settings.updated changes onto app.settings (Q-1-95)', () => {
    const store = createKineStore();
    const settings = { projectsRoot: null, 'onboarding.completedAt': null, defaults: { videoModel: null, draft: false } } as never;
    store.setState({ app: { ...store.getState().app, settings } });
    applyFrame(store, frame([ev('settings.updated', 'settings', { changes: { projectsRoot: '/tmp/p', defaults: { videoModel: 'seedance-2.5', draft: true } } })]));
    expect(store.getState().app.settings).toMatchObject({ projectsRoot: '/tmp/p', 'onboarding.completedAt': null, defaults: { videoModel: 'seedance-2.5', draft: true } });
  });

  it('ignores settings.updated before the app snapshot has loaded settings', () => {
    const store = createKineStore();
    applyFrame(store, frame([ev('settings.updated', 'settings', { changes: { projectsRoot: '/tmp/p' } })]));
    expect(store.getState().app.settings).toBeNull();
  });

  it('stream.reset clears that stream and drops its seq', () => {
    const store = createKineStore();
    applyFrame(store, frame([ev('node.upserted', 'n1', { x: 1 })], P));
    applyReset(store, P);
    expect(store.getState().entities['nodes']).toEqual({});
    expect(store.getState().streams[P]).toBeUndefined();
  });

  it('budget: 200 changed ids', async ({ annotate }) => {
    const store = createKineStore();
    const events = Array.from({ length: 200 }, (_, i) => ev('attempt.updated', `a${i}`, { state: 'generating' }));
    const run = (): number => {
      const t0 = performance.now();
      applyFrame(store, frame(events, P));
      return performance.now() - t0;
    };
    for (let i = 0; i < 3; i++) run(); // warm up
    const samples = Array.from({ length: 9 }, run).sort((x, y) => x - y);
    const median = samples[Math.floor(samples.length / 2)] ?? Infinity;
    await annotate(`applyFrame 200 ids: median ${median.toFixed(2)} ms of ${samples.length} runs`);
    expect(median, `median ${median.toFixed(2)} ms`).toBeLessThan(4 * 5); // 13 section 10 budget 4 ms x 5 CI margin
  });
});
