import { emptyEditorProject, type EditorProject, type Frame } from '@kine/schema';
import { describe, expect, it, vi } from 'vitest';
import { createEditorStore } from '../store/editor-store';
import { startLiveSync } from './live-sync';

const clip = (id: string): EditorProject['tracks']['main']['elements'][number] => ({ type: 'video', id, name: id, startTime: 0, duration: 50000, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId: `a-${id}`, source: null });
function film(name: string): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [clip(name)];
  return p;
}
const ev = (type: string) => ({ seq: 1, ts: 0, type, entityId: 'x', data: {} });
const frame = (...types: string[]): Frame => ({ stream: 'project:p1', fromSeq: 1, toSeq: types.length, events: types.map(ev) }) as unknown as Frame;

async function setup(syncRev = 1) {
  let stored = 1;
  let onFrame: (f: Frame) => void = () => undefined;
  const unsub = vi.fn();
  let release: (() => void) | null = null;
  let hold = false;
  const command = vi.fn(async (type: string) => {
    if (type === 'editor.assemble') return { rev: stored, assembled: false };
    if (hold) await new Promise<void>((r) => (release = r));
    stored = syncRev;
    return { rev: syncRev, changed: syncRev > 1, changes: [], offers: [{ id: 'o1', kind: 'swap', elementId: 'c', name: 'c', newName: 'd' }] };
  });
  const query = vi.fn(async () => ({ project: film(stored > 1 ? 'new' : 'old'), rev: stored, fps: 24 as const }));
  const subscribe = vi.fn((_s: string, _a: number | null, cb: (f: Frame) => void) => {
    onFrame = cb;
    return unsub;
  });
  const client = { command, query, subscribe } as never;
  const store = createEditorStore(client, 'p1');
  await store.getState().load();
  const frames: (() => void)[] = [];
  const schedule = vi.fn((cb: () => void) => {
    frames.push(cb);
    return frames.length;
  });
  const cancel = vi.fn();
  const stop = startLiveSync(client, store, 'p1', schedule as never, cancel);
  const runFrame = async () => {
    const cbs = frames.splice(0);
    cbs.forEach((c) => c());
    await vi.waitFor(() => undefined);
    await new Promise((r) => setTimeout(r, 0));
  };
  const syncs = () => command.mock.calls.filter((c) => c[0] === 'editor.sync').length;
  return { store, command, query, subscribe, stop, unsub, onFrame: (f: Frame) => onFrame(f), runFrame, syncs, frames, cancel, hold: (v: boolean) => (hold = v), release: () => release?.() };
}

describe('live sync (E2-T03b)', () => {
  it('subscribes to the project stream and runs one flush after load', async () => {
    const t = await setup();
    expect(t.subscribe.mock.calls[0]![0]).toBe('project:p1');
    expect(t.subscribe.mock.calls[0]![1]).toBeNull();
    await t.runFrame();
    expect(t.syncs()).toBe(1);
    expect(t.command).toHaveBeenCalledWith('editor.sync', {}, 'project:p1');
  });
  it('three trigger events in one frame make one editor.sync', async () => {
    const t = await setup();
    await t.runFrame();
    t.onFrame(frame('take.upserted', 'asset.updated'));
    t.onFrame(frame('card.upserted'));
    expect(t.frames.length).toBe(1);
    await t.runFrame();
    expect(t.syncs()).toBe(2);
  });
  it('a trigger during an in-flight sync makes exactly one more call', async () => {
    const t = await setup();
    t.hold(true);
    await t.runFrame();
    expect(t.syncs()).toBe(1);
    t.onFrame(frame('shot.upserted'));
    t.onFrame(frame('scene.reordered'));
    await t.runFrame();
    expect(t.syncs()).toBe(1);
    t.hold(false);
    t.release();
    await new Promise((r) => setTimeout(r, 0));
    await t.runFrame();
    expect(t.syncs()).toBe(2);
    await t.runFrame();
    expect(t.syncs()).toBe(2);
  });
  it('a non-trigger event makes no call', async () => {
    const t = await setup();
    await t.runFrame();
    t.onFrame(frame('node.upserted'));
    await t.runFrame();
    expect(t.syncs()).toBe(1);
  });
  it('a higher rev refetches editor.get, applies it and keeps the offers; an equal rev does not refetch', async () => {
    const eq = await setup(1);
    const before = eq.query.mock.calls.length;
    await eq.runFrame();
    expect(eq.query.mock.calls.length).toBe(before);
    const t = await setup(2);
    const q = t.query.mock.calls.length;
    await t.runFrame();
    expect(t.query.mock.calls.length).toBe(q + 1);
    expect(t.store.getState().rev).toBe(2);
    expect(t.store.getState().project.tracks.main.elements[0]!.id).toBe('new');
    expect(t.store.getState().offers).toHaveLength(1);
  });
  it('editor.updated with a higher rev refetches without sync', async () => {
    const t = await setup(1);
    await t.runFrame();
    const q = t.query.mock.calls.length;
    const s = t.syncs();
    t.onFrame({ stream: 'project:p1', fromSeq: 1, toSeq: 1, events: [{ seq: 1, ts: 0, type: 'editor.updated', entityId: 'e', data: { rev: 2, origin: 'auto' } }] } as unknown as Frame);
    await new Promise((r) => setTimeout(r, 0));
    expect(t.query.mock.calls.length).toBe(q + 1);
    expect(t.syncs()).toBe(s);
  });
  it('errors are logged, set no store error, and the next trigger retries', async () => {
    const t = await setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.command.mockRejectedValueOnce(new Error('boom'));
    await t.runFrame();
    expect(warn).toHaveBeenCalledWith('editor sync', 'boom');
    expect(t.store.getState().error).toBeNull();
    t.onFrame(frame('take.upserted'));
    await t.runFrame();
    expect(t.syncs()).toBe(2);
    warn.mockRestore();
  });
  it('dispose unsubscribes, cancels the frame and stops all calls', async () => {
    const t = await setup();
    t.stop();
    expect(t.unsub).toHaveBeenCalled();
    expect(t.cancel).toHaveBeenCalled();
    t.onFrame(frame('take.upserted'));
    await t.runFrame();
    expect(t.syncs()).toBe(0);
  });
});
