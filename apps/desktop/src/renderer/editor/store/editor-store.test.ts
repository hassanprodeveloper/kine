import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it, vi } from 'vitest';
import { createEditorStore, parseAspect } from './editor-store';
import { clipCount, projectDuration, sceneOf } from './selectors';

const clip = (id: string, startTime: number, duration = 50000): EditorProject['tracks']['main']['elements'][number] => ({ type: 'video', id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId: `a-${id}`, source: null });
function film(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [clip('c1', 0), clip('c2', 50000), clip('c3', 100000)];
  p.markers = [{ id: 'm1', time: 0, label: 'S01', sceneId: 's1' }, { id: 'm2', time: 100000, label: 'S02', sceneId: 's2' }];
  return p;
}
function fake(rev: number, assembled: boolean) {
  let stored = rev;
  const query = vi.fn(async () => ({ project: stored === 0 ? emptyEditorProject() : film(), rev: stored, fps: 24 as const }));
  const command = vi.fn(async () => {
    if (assembled) stored = 1;
    return { rev: stored, assembled };
  });
  return { query, command, client: { query, command } as never };
}

describe('editor store (E1-T02b)', () => {
  it('rev 0 + assembled: assembles once, refetches, ready with the clips', async () => {
    const f = fake(0, true);
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    expect(f.command).toHaveBeenCalledTimes(1);
    expect(f.command).toHaveBeenCalledWith('editor.assemble', {}, 'project:p1');
    expect(f.query).toHaveBeenCalledTimes(2);
    expect(s.getState().status).toBe('ready');
    expect(clipCount(s.getState().project)).toBe(3);
    expect(s.getState().rev).toBe(1);
  });
  it('rev 1: no assemble call', async () => {
    const f = fake(1, false);
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    expect(f.command).not.toHaveBeenCalled();
    expect(s.getState().status).toBe('ready');
    expect(clipCount(s.getState().project)).toBe(3);
  });
  it('rev 0 + not assembled: ready and empty', async () => {
    const f = fake(0, false);
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    expect(f.query).toHaveBeenCalledTimes(1);
    expect(s.getState().status).toBe('ready');
    expect(clipCount(s.getState().project)).toBe(0);
  });
  it('a rejection sets error', async () => {
    const s = createEditorStore({ query: vi.fn(async () => Promise.reject(new Error('boom'))), command: vi.fn() } as never, 'p1');
    await s.getState().load();
    expect(s.getState().status).toBe('error');
    expect(s.getState().error).toBe('boom');
  });
  it('seek clamps and snaps; setPlaying; select; tick', async () => {
    const f = fake(1, false);
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    s.getState().seek(-5);
    expect(s.getState().currentTime).toBe(0);
    s.getState().seek(999999);
    expect(s.getState().currentTime).toBe(150000);
    s.getState().seek(52400); // a frame is 5000 ticks at 24 fps
    expect(s.getState().currentTime).toBe(50000);
    s.getState().seek(7000);
    expect(s.getState().currentTime).toBe(5000);
    s.getState().setPlaying(true);
    expect(s.getState().playing).toBe(true);
    s.getState().setPlaying(false);
    expect(s.getState().playing).toBe(false);
    s.getState().tick(1234);
    expect(s.getState().currentTime).toBe(1234);
    s.getState().select('c2');
    expect(s.getState().selectedId).toBe('c2');
  });
  it('selectors: duration and sceneOf', () => {
    const p = film();
    expect(projectDuration(p)).toBe(150000);
    expect(projectDuration(emptyEditorProject())).toBe(0);
    expect(sceneOf(p, 'c1')).toBe('s1');
    expect(sceneOf(p, 'c2')).toBe('s1');
    expect(sceneOf(p, 'c3')).toBe('s2');
    expect(sceneOf(p, 'nope')).toBeNull();
  });
  it('parseAspect', () => {
    expect(parseAspect('9:16')).toBeCloseTo(9 / 16);
    expect(parseAspect(undefined)).toBeCloseTo(16 / 9);
    expect(parseAspect('x')).toBeCloseTo(16 / 9);
  });
});

describe('editor store applyRemote (E2-T03b)', () => {
  async function ready() {
    const f = fake(1, false);
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    return s;
  }
  it('keeps the selection when the id still exists and drops it otherwise', async () => {
    const s = await ready();
    s.getState().select('c2');
    const next = film();
    s.getState().applyRemote(next, 2);
    expect(s.getState().selectedId).toBe('c2');
    expect(s.getState().rev).toBe(2);
    next.tracks.main.elements = next.tracks.main.elements.filter((e) => e.id !== 'c2');
    s.getState().applyRemote(next, 3);
    expect(s.getState().selectedId).toBeNull();
  });
  it('clamps the time to the new duration without snapping, and keeps playing', async () => {
    const s = await ready();
    s.setState({ currentTime: 149000, playing: true });
    const next = film();
    next.tracks.main.elements = next.tracks.main.elements.slice(0, 2);
    s.getState().applyRemote(next, 2);
    expect(s.getState().currentTime).toBe(100000);
    expect(s.getState().playing).toBe(true);
    s.setState({ currentTime: 12345 });
    s.getState().applyRemote(next, 3);
    expect(s.getState().currentTime).toBe(12345);
  });
  it('starts with no offers and setOffers stores them', async () => {
    const s = await ready();
    expect(s.getState().offers).toEqual([]);
    s.getState().setOffers([{ id: 'o', kind: 'swap', elementId: 'c1', name: 'c1', newName: 'x' }]);
    expect(s.getState().offers).toHaveLength(1);
  });
});

describe('editor store offers and rebuild (E2-T04)', () => {
  const offer = (id: string) => ({ id, kind: 'remove' as const, elementId: 'c1', name: 'c1', newName: null });
  function synced(resultRev: number, storedRev: number) {
    const query = vi.fn(async () => ({ project: film(), rev: storedRev, fps: 24 as const }));
    const command = vi.fn(async () => ({ rev: resultRev, changed: resultRev > 1, changes: [{ kind: 'replace' as const, elementId: 'c2', name: 'c2' }], offers: [offer('o2')] }));
    const s = createEditorStore({ query, command } as never, 'p1');
    s.setState({ status: 'ready', rev: 1, offers: [offer('o1'), offer('o2')] });
    return { s, query, command };
  }
  it('accept sends accept:[id], stores the offers and refetches on a higher rev', async () => {
    const f = synced(2, 2);
    await f.s.getState().acceptOffer('o1');
    expect(f.command).toHaveBeenCalledWith('editor.sync', { accept: ['o1'] }, 'project:p1');
    expect(f.s.getState().offers.map((o) => o.id)).toEqual(['o2']);
    expect(f.query).toHaveBeenCalledTimes(1);
    expect(f.s.getState().rev).toBe(2);
  });
  it('accept does not refetch at the same rev', async () => {
    const f = synced(1, 1);
    await f.s.getState().acceptOffer('o1');
    expect(f.query).not.toHaveBeenCalled();
  });
  it('dismiss hides only that id', () => {
    const f = synced(1, 1);
    f.s.getState().dismissOffer('o1');
    expect([...f.s.getState().dismissed]).toEqual(['o1']);
  });
  it('rebuild dry-run returns the changes and never refetches or stores offers', async () => {
    const f = synced(2, 2);
    const changes = await f.s.getState().rebuild(true);
    expect(f.command).toHaveBeenCalledWith('editor.sync', { rebuild: true, dryRun: true }, 'project:p1');
    expect(changes).toHaveLength(1);
    expect(f.query).not.toHaveBeenCalled();
    expect(f.s.getState().rev).toBe(1);
    expect(f.s.getState().offers).toHaveLength(2);
  });
  it('rebuild refetches and applies on a higher rev', async () => {
    const f = synced(2, 2);
    await f.s.getState().rebuild(false);
    expect(f.query).toHaveBeenCalledTimes(1);
    expect(f.s.getState().rev).toBe(2);
  });
});
