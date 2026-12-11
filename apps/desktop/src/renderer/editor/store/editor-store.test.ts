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

describe('editor store selection (E3-T02b, A-E3-6)', () => {
  async function ready() {
    const f = fake(1, false);
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    return s;
  }
  it('replace, toggle, selectedId is the last added, null clears', async () => {
    const s = await ready();
    s.getState().select('c1');
    s.getState().select('c3', 'toggle');
    expect(s.getState().selectedIds).toEqual(['c1', 'c3']);
    expect(s.getState().selectedId).toBe('c3');
    s.getState().select('c3', 'toggle');
    expect(s.getState().selectedIds).toEqual(['c1']);
    expect(s.getState().selectedId).toBe('c1');
    s.getState().select('c2');
    expect(s.getState().selectedIds).toEqual(['c2']);
    s.getState().select(null);
    expect(s.getState().selectedIds).toEqual([]);
    expect(s.getState().selectedId).toBeNull();
  });
  it('selectAll skips placeholders; applyRemote drops vanished ids', async () => {
    const s = await ready();
    const p = film();
    p.tracks.main.elements.push({ type: 'placeholder', id: 'ph', name: 'ph', startTime: 150000, duration: 5000, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto', shotId: 'sh', sceneId: 'sc' });
    s.setState({ project: p });
    s.getState().selectAll();
    expect(s.getState().selectedIds).toEqual(['c1', 'c2', 'c3']);
    const next = film();
    next.tracks.main.elements = next.tracks.main.elements.filter((e) => e.id !== 'c2');
    s.getState().applyRemote(next, 5);
    expect(s.getState().selectedIds).toEqual(['c1', 'c3']);
  });
  it('snapping defaults on and toggles', async () => {
    const s = await ready();
    expect(s.getState().snapping).toBe(true);
    s.getState().setSnapping(false);
    expect(s.getState().snapping).toBe(false);
  });
  it('ripple defaults off; split, delete and trim run as undoable commands', async () => {
    const s = await ready();
    expect(s.getState().ripple).toBe(false);
    s.getState().select('c2');
    s.getState().seek(60000);
    s.getState().split('both');
    expect(clipCount(s.getState().project)).toBe(4);
    s.getState().undo();
    expect(clipCount(s.getState().project)).toBe(3);
    s.getState().trim(['c2'], 'right', -10000);
    expect(s.getState().project.tracks.main.elements.find((e) => e.id === 'c2')!.duration).toBe(40000);
    s.getState().setRipple(true);
    expect(s.getState().ripple).toBe(true);
    s.getState().select('c1');
    s.getState().deleteSelected();
    expect(s.getState().project.tracks.main.elements.map((e) => e.startTime)).toEqual([0, 50000]);
  });
  it('execute passes the whole selection to the command', async () => {
    const s = await ready();
    let seen: readonly string[] = [];
    s.getState().select('c1');
    s.getState().select('c2', 'toggle');
    s.getState().execute({ label: 'x', apply: (_p, ctx) => ((seen = ctx.selectedIds), null) });
    expect(seen).toEqual(['c1', 'c2']);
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

// E3-T01b: user edits are saved as origin:'user', rebased on stale_rev, and never mix with engine changes.
describe('editor store edits (E3-T01b, A-E3-4)', () => {
  const shift = (id: string, by: number) => ({
    label: `Shift ${id}`,
    apply: (p: EditorProject) => {
      const q = structuredClone(p);
      q.tracks.main.elements.find((e) => e.id === id)!.startTime += by;
      return { project: q, targets: [id] };
    },
  });
  const startOf = (p: EditorProject, id: string) => p.tracks.main.elements.find((e) => e.id === id)!.startTime;
  type Save = { project: EditorProject; baseRev: number; origin: string };
  function edit(opts: { failSaves?: string[]; remote?: () => EditorProject } = {}) {
    let rev = 1;
    const fails = [...(opts.failSaves ?? [])];
    const saves: Save[] = [];
    const release: Array<() => void> = [];
    const query = vi.fn(async () => ({ project: opts.remote?.() ?? film(), rev, fps: 24 as const }));
    const command = vi.fn(async (type: string, payload: unknown) => {
      if (type !== 'editor.save') return { rev, assembled: false };
      saves.push(payload as Save);
      await new Promise<void>((res) => release.push(res));
      const f = fails.shift();
      if (f !== undefined) throw new Error(f);
      return { rev: ++rev };
    });
    const go = () => release.shift()?.();
    return { query, command, saves, go, bump: () => (rev += 1), client: { query, command } as never };
  }
  const flushAll = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

  it('execute saves with origin user and the current baseRev, and sets history flags', async () => {
    const f = edit();
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    s.getState().execute(shift('c2', 1000));
    expect(startOf(s.getState().project, 'c2')).toBe(51000);
    expect(s.getState().project.tracks.main.elements[1]!.origin).toBe('user');
    expect(s.getState().canUndo).toBe(true);
    expect(f.saves).toHaveLength(1);
    expect(f.saves[0]).toMatchObject({ baseRev: 1, origin: 'user' });
    f.go();
    await flushAll();
    expect(s.getState().rev).toBe(2);
    expect(s.getState().saving).toBe(false);
  });
  it('two quick executes make at most two saves, the last with the latest project', async () => {
    const f = edit();
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    s.getState().execute(shift('c1', 1000));
    s.getState().execute(shift('c2', 2000));
    s.getState().execute(shift('c3', 3000));
    f.go();
    await flushAll();
    f.go();
    await flushAll();
    expect(f.saves).toHaveLength(2);
    expect(startOf(f.saves[1]!.project, 'c3')).toBe(103000);
    expect(f.saves[1]!.baseRev).toBe(2);
  });
  it('stale_rev refetches, rebases and retries once; a second failure sets saveError and retrySave clears it', async () => {
    const f = edit({ failSaves: ['stale_rev: stored 3, got 1', 'boom', 'boom'] });
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    s.getState().execute(shift('c2', 1000));
    f.bump();
    f.go();
    await flushAll();
    expect(f.query).toHaveBeenCalledTimes(2);
    expect(s.getState().rev).toBe(2);
    f.go();
    await flushAll();
    expect(f.saves).toHaveLength(2);
    expect(f.saves[1]!.baseRev).toBe(2);
    expect(startOf(f.saves[1]!.project, 'c2')).toBe(51000);
    expect(s.getState().saveError).toBe('Changes not saved');
    s.getState().retrySave();
    expect(s.getState().saveError).toBeNull();
    f.go();
    await flushAll();
    expect(s.getState().saveError).toBe('Changes not saved');
    s.getState().retrySave();
    f.go();
    await flushAll();
    expect(s.getState().saveError).toBeNull();
    expect(s.getState().rev).toBeGreaterThan(2);
  });
  it('applyRemote never changes canUndo and rebases unsaved patches; undo keeps a remote change to another element', async () => {
    const f = edit();
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    s.getState().applyRemote(film(), 1);
    expect(s.getState().canUndo).toBe(false);
    s.getState().execute(shift('c1', 1000));
    f.go();
    await flushAll();
    const remote = film();
    remote.tracks.main.elements.find((e) => e.id === 'c3')!.startTime += 9000;
    s.getState().applyRemote(remote, 5);
    expect(s.getState().canUndo).toBe(true);
    s.getState().undo();
    expect(startOf(s.getState().project, 'c1')).toBe(0);
    expect(startOf(s.getState().project, 'c3')).toBe(109000);
    expect(s.getState().canRedo).toBe(true);
  });
  it('a non-dry-run rebuild clears history', async () => {
    const f = edit();
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    s.getState().execute(shift('c1', 1000));
    f.go();
    await flushAll();
    f.command.mockImplementation(async () => ({ rev: 1, changed: false, changes: [], offers: [] }) as never);
    await s.getState().rebuild(true);
    expect(s.getState().canUndo).toBe(true);
    await s.getState().rebuild(false);
    expect(s.getState().canUndo).toBe(false);
  });
});

describe('editor store tracks and markers (E3-T04, A-E3-13, A-E3-14)', () => {
  async function ready() {
    const f = fake(1, false);
    const s = createEditorStore(f.client, 'p1');
    await s.getState().load();
    return s;
  }
  it('add, mute, hide and remove a track are each one undoable edit', async () => {
    const s = await ready();
    s.getState().addTrack('overlay');
    s.getState().addTrack('audio');
    expect(s.getState().project.tracks.overlay.map((t) => t.id)).toEqual(['overlay-1']);
    s.getState().toggleTrackMute('main');
    s.getState().toggleTrackHidden('overlay-1');
    expect(s.getState().project.tracks.main.muted).toBe(true);
    expect(s.getState().project.tracks.overlay[0]!.hidden).toBe(true);
    s.getState().removeTrack('overlay-1');
    expect(s.getState().project.tracks.overlay).toEqual([]);
    s.getState().undo();
    expect(s.getState().project.tracks.overlay).toHaveLength(1);
    s.getState().removeTrack('main');
    expect(s.getState().project.tracks.main.id).toBe('main');
  });
  it('M toggles a user marker at the playhead; undo restores', async () => {
    const s = await ready();
    s.getState().seek(120000);
    s.getState().toggleMarkerAtPlayhead();
    expect(s.getState().project.markers.filter((m) => m.sceneId === null).map((m) => m.time)).toEqual([120000]);
    s.getState().toggleMarkerAtPlayhead();
    expect(s.getState().project.markers.filter((m) => m.sceneId === null)).toEqual([]);
    s.getState().undo();
    expect(s.getState().project.markers.filter((m) => m.sceneId === null)).toHaveLength(1);
  });
});
