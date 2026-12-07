import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../index';

const ev = (type: string, entityId: string, data: object) => ({ type, entityId, data }) as never;
const frame = (seq: number, events: unknown[]) => ({ stream: 'project:p1' as never, fromSeq: seq, toSeq: seq, events: events as never[] });

describe('sequences slice', () => {
  it('starts empty, merges sequence.upserted patches and drops a sequence.removed one', () => {
    const store = createKineStore();
    expect(store.getState().entities['sequences']).toEqual({});
    applyFrame(store, frame(1, [ev('sequence.upserted', 'a', { ord: 0, title: 'One' }), ev('sequence.upserted', 'b', { ord: 1, title: 'Two' })]));
    applyFrame(store, frame(2, [ev('sequence.upserted', 'b', { act_label: 'Act I' })]));
    expect(store.getState().entities['sequences']!['b']).toEqual({ ord: 1, title: 'Two', act_label: 'Act I' });
    applyFrame(store, frame(3, [ev('sequence.removed', 'b', {})]));
    expect(Object.keys(store.getState().entities['sequences']!)).toEqual(['a']);
  });
});
