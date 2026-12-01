import type { Event } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { applyFrame } from './apply-frame';
import { createKineStore } from './index';
import { watchStudioCard } from './studio-stream';

const P = 'project:01JZZZZZZZZZZZZZZZZZZZZZZZ' as const;
const ev = (entityId: string, data: object, seq: number): Event => ({ seq, ts: 1, type: 'studio.updated', entityId, data });

describe('studio stream (H9)', () => {
  it('an update re-renders only the affected card, once per frame', () => {
    const store = createKineStore();
    let a = 0;
    let b = 0;
    watchStudioCard(store, 'a', () => a++);
    watchStudioCard(store, 'b', () => b++);
    applyFrame(store, { stream: P, fromSeq: 1, toSeq: 1, events: [ev('a', { refineState: 'pending' }, 1), ev('b', { refineState: 'pending' }, 2)] });
    expect([a, b]).toEqual([1, 1]);
    applyFrame(store, { stream: P, fromSeq: 3, toSeq: 3, events: [ev('a', { refineState: 'done', refinedPrompt: 'p' }, 3)] });
    expect([a, b]).toEqual([2, 1]);
    expect(store.getState().entities['studio']?.['a']).toEqual({ refineState: 'done', refinedPrompt: 'p' });
  });
});
