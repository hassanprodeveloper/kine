import { describe, expect, it } from 'vitest';
import { applyFrame, createKineStore } from '../index';

const ev = (type: string, entityId: string, data: object) => ({ type, entityId, data }) as never;
const frame = (seq: number, events: unknown[]) => ({ stream: 'project:p1' as never, fromSeq: seq, toSeq: seq, events: events as never[] });

describe('subjects, looks and identities slices', () => {
  it('start empty', () => {
    const e = createKineStore().getState().entities;
    expect([e['subjects'], e['looks'], e['identities']]).toEqual([{}, {}, {}]);
  });

  it('subject.upserted merges a patch into one subject; subject.removed deletes it', () => {
    const store = createKineStore();
    applyFrame(store, frame(1, [ev('subject.upserted', 's1', { name: 'Esme', kind: 'character' }), ev('subject.upserted', 's2', { name: 'Bex' })]));
    const s2 = store.getState().entities['subjects']!['s2'];
    applyFrame(store, frame(2, [ev('subject.upserted', 's1', { name: 'Esme Q' })]));
    const subjects = store.getState().entities['subjects']!;
    expect(subjects['s1']).toEqual({ name: 'Esme Q', kind: 'character' });
    expect(subjects['s2']).toBe(s2);
    applyFrame(store, frame(3, [ev('subject.removed', 's1', {})]));
    expect(Object.keys(store.getState().entities['subjects']!)).toEqual(['s2']);
  });

  it('look.upserted updates one look and leaves the other object identical', () => {
    const store = createKineStore();
    applyFrame(store, frame(1, [ev('look.upserted', 'l1', { subject_id: 's1', name: 'default', locked_at: null }), ev('look.upserted', 'l2', { subject_id: 's1', name: 'jacket' })]));
    const l2 = store.getState().entities['looks']!['l2'];
    applyFrame(store, frame(2, [ev('look.upserted', 'l1', { locked_at: 5 })]));
    const looks = store.getState().entities['looks']!;
    expect(looks['l1']).toEqual({ subject_id: 's1', name: 'default', locked_at: 5 });
    expect(looks['l2']).toBe(l2);
  });

  it('look.removed drops the look from the slice and leaves the other', () => {
    const store = createKineStore();
    applyFrame(store, frame(1, [ev('look.upserted', 'l1', { subject_id: 's1', name: 'default' }), ev('look.upserted', 'l2', { subject_id: 's1', name: 'jacket' })]));
    const l1 = store.getState().entities['looks']!['l1'];
    applyFrame(store, frame(2, [ev('look.removed', 'l2', { id: 'l2', subjectId: 's1' })]));
    const looks = store.getState().entities['looks']!;
    expect(Object.keys(looks)).toEqual(['l1']);
    expect(looks['l1']).toBe(l1);
  });

  it('identity.updated updates one identity', () => {
    const store = createKineStore();
    applyFrame(store, frame(1, [ev('identity.updated', 'i1', { look_id: 'l1', status: 'pending' }), ev('identity.updated', 'i2', { look_id: 'l2', status: 'pending' })]));
    const i2 = store.getState().entities['identities']!['i2'];
    applyFrame(store, frame(2, [ev('identity.updated', 'i1', { status: 'active', external_id: 'asset-1' })]));
    const ids = store.getState().entities['identities']!;
    expect(ids['i1']).toEqual({ look_id: 'l1', status: 'active', external_id: 'asset-1' });
    expect(ids['i2']).toBe(i2);
  });
});
