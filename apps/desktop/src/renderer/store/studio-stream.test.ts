import type { Event } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { applyFrame } from './apply-frame';
import { createKineStore } from './index';
import { selectStudioTakes } from './studio-stream';

const P = 'project:01JZZZZZZZZZZZZZZZZZZZZZZZ' as const;
const ev = (entityId: string, data: object, seq: number): Event => ({ seq, ts: 1, type: 'take.upserted', entityId, data });

describe('studio stream (H9)', () => {
  it('a take patch changes only that take, once per frame', () => {
    const store = createKineStore();
    applyFrame(store, { stream: P, fromSeq: 1, toSeq: 2, events: [ev('a', { status: 'generating' }, 1), ev('b', { status: 'waiting' }, 2)] });
    const before = selectStudioTakes(store.getState());
    applyFrame(store, { stream: P, fromSeq: 3, toSeq: 3, events: [ev('a', { status: 'ready', output_asset_id: 'x' }, 3)] });
    const after = selectStudioTakes(store.getState());
    expect(after['b']).toBe(before['b']);
    expect(after['a']).toEqual({ status: 'ready', output_asset_id: 'x' });
  });
});
