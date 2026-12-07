import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../index';

describe('brain slice (FB2-T05)', () => {
  it('a brain.updated event lands in brain[projectId]', () => {
    const store = createKineStore();
    expect(store.getState().entities['brain']).toEqual({});
    const events = [{ seq: 1, ts: 0, type: 'brain.updated', entityId: 'p1', data: { projectId: 'p1', state: 'warm', turns: 3, estTokens: 100, rebuildReason: 'guide changed' } }];
    applyFrame(store, { stream: 'project:p1' as never, fromSeq: 1, toSeq: 1, events: events as never[] });
    expect(store.getState().entities['brain']!['p1']).toMatchObject({ state: 'warm', turns: 3, estTokens: 100, rebuildReason: 'guide changed' });
  });
});
