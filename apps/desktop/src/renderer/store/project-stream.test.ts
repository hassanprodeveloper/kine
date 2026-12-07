import { ProjectSnapshotProjectSchema, type Event } from '@kine/schema';
import type { Frame, KineClient } from '@kine/schema/client';
import { describe, expect, it, vi } from 'vitest';
import { createKineStore } from './index';
import { connectProjectStream, parseSnapshot, seedFromSnapshot } from './project-stream';

const PID = '01JZZZZZZZZZZZZZZZZZZZZZZZ';
const STREAM = `project:${PID}`;
const node = (id: string, x: number) => ({
  id, type: 'script', canvas: 'root', ref_id: null, idem_key: `k-${id}`, state: 'ready', state_reason: null, approval: 'none', x, y: 0, created_at: 1, updated_at: 1,
});
const project = {
  id: PID, name: 'P', slug: 'p', schema_version: 1, script_locked_version_id: null, brief: null, paused_reason: null, created_at: 1, updated_at: 1,
  video_type: 'custom', preferences: { fields: {}, custom: [], profileOverrides: {} }, benchmark: null, style_policy: { inAssetImages: true, inVideoPrompts: true }, style_lock: null,
  settings: ProjectSnapshotProjectSchema.shape.settings.parse({}),
  style: ProjectSnapshotProjectSchema.shape.style.parse({}),
};
const snap = (lastSeq: number, nodes = [node('n1', 5)]) => ({ project, lastSeq, nodes, scenes: [], subjects: [], looks: [], identities: [], ideas: [], lessons: [], cards: [], takes: [], attempts: [], shots: [], shotsCards: {}, shotLooks: [], sceneSubjects: [] });

function fakeClient(snaps: unknown[]) {
  const subs: { afterSeq: number | null; onFrame: (f: Frame) => void; onReset?: () => void; off: ReturnType<typeof vi.fn> }[] = [];
  const query = vi.fn(async () => snaps.shift());
  const client = {
    query,
    command: vi.fn(),
    subscribe: (_s: string, afterSeq: number | null, onFrame: (f: Frame) => void, onReset?: () => void) => {
      const off = vi.fn();
      subs.push({ afterSeq, onFrame, onReset, off });
      return off;
    },
  } as unknown as KineClient;
  return { client, subs, query };
}
const ev = (seq: number, id: string, data: unknown): Event => ({ seq, ts: 1, type: 'node.upserted', entityId: id, data });

describe('seedFromSnapshot', () => {
  it('keys array sections by id and the project by its id', () => {
    const e = seedFromSnapshot(parseSnapshot(snap(3, [node('n1', 1), node('n2', 2)])));
    expect(Object.keys(e['nodes']!)).toEqual(['n1', 'n2']);
    expect(e['project']![PID]).toMatchObject({ id: PID, name: 'P' });
    expect(e['scenes']).toEqual({});
  });
  it('keeps the shotsCards map (W22) as its own slice', () => {
    const e = seedFromSnapshot(parseSnapshot({ ...snap(1), shotsCards: { s1: ['c2', 'c1'] } }));
    expect(e['shotsCards']).toEqual({ s1: ['c2', 'c1'] });
  });
  it('keys the shots section and the shot cards into the shots and cards slices (S2-T04d)', () => {
    const shot = {
      id: 'h1', scene_id: 'sc', order_key: 'a', folder_name: 'SH01', duration_sec: 5, model_id: null, settings: {}, spec: {},
      prompt_override: 'p', chain_prev: false, stale_chain_at: null, status: 'draft_spec', approved_at: null,
    };
    const card = { id: 'c1', node_id: 'sn', kind: 'shot_video', look_id: null, shot_id: 'h1', selected_take_id: null, current_take_id: null, take_count: 0 };
    const e = seedFromSnapshot(parseSnapshot({ ...snap(1), shots: [shot], cards: [card] }));
    expect(e['shots']).toEqual({ h1: shot });
    expect(e['cards']).toEqual({ c1: card });
    expect(() => parseSnapshot({ ...snap(1), shots: undefined })).toThrow();
  });
});

describe('connectProjectStream', () => {
  it('snapshots, seeds, then subscribes from lastSeq and folds frames', async () => {
    const store = createKineStore();
    const { client, subs } = fakeClient([snap(7)]);
    const conn = connectProjectStream(client, store, PID);
    await conn.ready;
    expect(store.getState().entities['nodes']!['n1']).toMatchObject({ x: 5 });
    expect(store.getState().streams[STREAM]).toBe(7);
    expect(subs[0]!.afterSeq).toBe(7);
    subs[0]!.onFrame({ stream: STREAM, fromSeq: 8, toSeq: 8, events: [ev(8, 'n1', { x: 99 })] } as Frame);
    expect(store.getState().entities['nodes']!['n1']).toMatchObject({ x: 99, type: 'script' });
    expect(store.getState().streams[STREAM]).toBe(8);
  });

  it('re-snapshots and resubscribes on stream.reset', async () => {
    const store = createKineStore();
    const { client, subs, query } = fakeClient([snap(7), snap(20, [node('n1', 1), node('n9', 2)])]);
    const conn = connectProjectStream(client, store, PID);
    await conn.ready;
    subs[0]!.onReset?.();
    await vi.waitFor(() => expect(subs).toHaveLength(2));
    expect(query).toHaveBeenCalledTimes(2);
    expect(subs[0]!.off).toHaveBeenCalled();
    expect(subs[1]!.afterSeq).toBe(20);
    expect(Object.keys(store.getState().entities['nodes']!)).toEqual(['n1', 'n9']);
  });

  it('dispose before the snapshot lands subscribes to nothing', async () => {
    const store = createKineStore();
    const { client, subs } = fakeClient([snap(1)]);
    const conn = connectProjectStream(client, store, PID);
    conn.dispose();
    await conn.ready;
    expect(subs).toHaveLength(0);
  });
});

describe('errors are reported, not swallowed', () => {
  it('a failing snapshot calls onError and subscribes to nothing', async () => {
    const store = createKineStore();
    const { client, subs } = fakeClient([]);
    (client as unknown as { query: unknown }).query = vi.fn().mockRejectedValue(new Error('engine said no'));
    const onError = vi.fn();
    await connectProjectStream(client, store, PID, onError).ready;
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'engine said no' }));
    expect(subs).toHaveLength(0);
  });

  it('a snapshot that does not match the schema is an error, not seeded', async () => {
    const store = createKineStore();
    const { client } = fakeClient([{ project: { id: PID }, lastSeq: 1 }]);
    const onError = vi.fn();
    await connectProjectStream(client, store, PID, onError).ready;
    expect(onError).toHaveBeenCalledTimes(1);
    expect(store.getState().entities['nodes']).toEqual({});
  });

  it('a failing re-snapshot after stream.reset is reported', async () => {
    const store = createKineStore();
    const { client, subs } = fakeClient([snap(7)]);
    const onError = vi.fn();
    await connectProjectStream(client, store, PID, onError).ready;
    (client as unknown as { query: unknown }).query = vi.fn().mockRejectedValue(new Error('gone'));
    subs[0]!.onReset?.();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'gone' })));
  });
});
