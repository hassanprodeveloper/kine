import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneDetailResult } from '@kine/schema';
import { kineStore } from '../store';
import { approveFlow, clock, generateVideosFlow, filmLookText, ScenePanelBody, sceneDetailKey, sceneFacts, sceneHeading } from './ScenePanelLive';

const detail = (over: Partial<SceneDetailResult> = {}): SceneDetailResult => ({
  id: 's5',
  number: 5,
  name: 'EXT. OPEN WATER - NIGHT',
  status: 'not_approved',
  scriptVersionId: null,
  slugline: 'EXT. OPEN WATER - NIGHT',
  estDurationSec: 65,
  characterCount: 3,
  location: { subjectId: 'l', name: 'Open water', lookUsed: { lookId: 'lk', name: 'Night', lockedAssetId: 'a1' } },
  summary: 'Ali and Mara cross open water.',
  text: 'EXT. OPEN WATER - NIGHT\n\nThe engine coughs.',
  characters: [
    { subjectId: 'c1', name: 'Ali', lookUsed: { lookId: 'k1', name: 'Jacket', lockedAssetId: 'a2' } },
    { subjectId: 'c2', name: 'Mara', lookUsed: { lookId: 'k2', name: 'Coat', lockedAssetId: null } },
  ],
  props: [{ subjectId: 'p', name: 'Ferry ticket', lookUsed: null }],
  filmLook: { overridden: false, lens: null, lighting: null, palette: null, filmLook: null, freeText: null },
  approved: false,
  shotsNodeId: null,
  ...over,
});

const html = (d: SceneDetailResult) => renderToStaticMarkup(<ScenePanelBody detail={d} projectId="p1" />);

describe('scene panel text', () => {
  it('formats the duration and the heading (the slugline stands in for the name, U29)', () => {
    expect(clock(65)).toBe('1:05');
    expect(sceneHeading(detail())).toBe('S05 · EXT. OPEN WATER - NIGHT');
    expect(sceneHeading(detail({ name: null }))).toBe('S05 · Untitled scene');
  });

  it('facts: estimated duration, characters, location; a missing value is left out', () => {
    expect(sceneFacts(detail())).toEqual(['1:05 estimated', '3 characters', 'Open water']);
    expect(sceneFacts(detail({ estDurationSec: null, characterCount: 1, location: null }))).toEqual(['1 character']);
  });

  it('film look: the project default, or the fields of a scene override', () => {
    expect(filmLookText(detail().filmLook)).toBe('Project default');
    expect(filmLookText({ overridden: true, lens: '85mm', lighting: null, palette: 'teal', filmLook: 'Noir', freeText: null })).toBe('Noir · 85mm · teal');
  });
});

describe('scene panel (W17)', () => {
  it('shows the sections in order, read-only, with no Edit with Claude section before S4-T06', () => {
    const out = html(detail());
    const order = ['Scene</div>', 'Scene text', 'Characters', 'Location and props', 'Style'].map((t) => out.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain('Not approved');
    expect(out).toContain('Approve scene');
    expect(out).toContain('Project default');
    expect(out).not.toContain('Edit with Claude');
    expect(out).toContain('The engine coughs.');
  });

  it('locked sheets show their image and the Locked badge; an unlocked look shows neither', () => {
    const out = html(detail());
    expect(out).toContain('app-media://p/p1/a2');
    // Ali (locked) and the location (locked); Mara's look is not locked and the prop has no look.
    expect(out.match(/Locked/g)).toHaveLength(2);
  });

  it('approved: the lock note and Generate videos replace Approve scene', () => {
    const out = html(detail({ approved: true, status: 'approved' }));
    expect(out).toContain('Approved');
    expect(out).toContain('Scene approved. Text, characters and looks are locked');
    expect(out).not.toContain('Approve scene');
  });
});

describe('scene detail key', () => {
  it('changes with the scene row, its shots and the take count, and not with another scene', () => {
    const e = (over: Record<string, Record<string, unknown>> = {}) => ({
      scenes: { a: { slugline: 'x' }, b: { slugline: 'y' } },
      shots: { s1: { scene_id: 'a', status: 'idle', approved_at: null } },
      takes: {},
      ...over,
    });
    const base = sceneDetailKey(e(), 'a');
    expect(sceneDetailKey(e(), 'a')).toBe(base);
    expect(sceneDetailKey(e({ scenes: { a: { slugline: 'x' }, b: { slugline: 'changed' } } }), 'a')).toBe(base);
    expect(sceneDetailKey(e({ scenes: { a: { slugline: 'z' }, b: { slugline: 'y' } } }), 'a')).not.toBe(base);
    expect(sceneDetailKey(e({ shots: { s1: { scene_id: 'a', status: 'approved', approved_at: 3 } } }), 'a')).not.toBe(base);
    expect(sceneDetailKey(e({ takes: { t: {} } }), 'a')).not.toBe(base);
  });
});

describe('scene text (A-18 extended to the scene panel)', () => {
  it('bolds the slugline and character cue lines as <b> runs, leaves action lines plain', () => {
    const out = html(detail({ text: 'EXT. OPEN WATER - NIGHT\n\nThe engine coughs.\n\nMARA\nWe are late.' }));
    expect(out).toContain('<b>EXT. OPEN WATER - NIGHT</b>');
    expect(out).toContain('<b>MARA</b>');
    expect(out).not.toContain('<b>The engine coughs.');
    expect(out).not.toContain('<b>We are late.');
  });
});

describe('approve confirmation (R3, W19)', () => {
  const open = (): string | null => kineStore.getState().ui.approveSceneId;
  beforeEach(() => kineStore.setState((s) => ({ ui: { ...s.ui, approveSceneId: null } })));

  it('Approve sets ui.approveSceneId and sends nothing', () => {
    const send = vi.fn(() => Promise.resolve(null));
    approveFlow('s5', send).open();
    expect(open()).toBe('s5');
    expect(send).not.toHaveBeenCalled();
  });

  it('Cancel clears it and sends nothing', () => {
    const send = vi.fn(() => Promise.resolve(null));
    const flow = approveFlow('s5', send);
    flow.open();
    flow.cancel();
    expect(open()).toBeNull();
    expect(send).not.toHaveBeenCalled();
  });

  it('Confirm sends one scene.approve for the scene and then clears it, however often it is pressed meanwhile', async () => {
    let release: () => void = () => undefined;
    const send = vi.fn<(id: string) => Promise<null>>(() => new Promise<null>((r) => (release = () => r(null))));
    const flow = approveFlow('s5', send);
    flow.open();
    const first = flow.confirm();
    void flow.confirm();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('s5');
    expect(open()).toBe('s5');
    release();
    await first;
    expect(open()).toBeNull();
  });

  it('a refused approval still closes the confirmation', async () => {
    const flow = approveFlow('s5', () => Promise.reject(new Error('locked')));
    flow.open();
    await flow.confirm();
    expect(open()).toBeNull();
  });

  it('the dialog is not part of the panel while the confirmation is closed; the heading it names is the panel heading', () => {
    expect(html(detail())).not.toContain('Approve S05');
    expect(sceneHeading(detail())).toBe('S05 · EXT. OPEN WATER - NIGHT');
  });
});

describe('Generate videos flow (W20, C5, R5)', () => {
  it('sends one scene.generateVideos while the scene has no Shots node, however often it is pressed meanwhile', async () => {
    let release: () => void = () => undefined;
    const send = vi.fn<(id: string) => Promise<null>>(() => new Promise<null>((r) => (release = () => r(null))));
    const focus = vi.fn();
    const press = generateVideosFlow('s5', send, () => null, focus);
    const first = press();
    void press();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('s5');
    release();
    await first;
    expect(focus).not.toHaveBeenCalled();
  });

  it('a press with a Shots node sends nothing and focuses that node', async () => {
    const send = vi.fn(() => Promise.resolve(null));
    const focus = vi.fn();
    await generateVideosFlow('s5', send, () => 'n9', focus)();
    expect(send).not.toHaveBeenCalled();
    expect(focus).toHaveBeenCalledWith('n9');
  });

  it('reads the Shots node at press time: the second press after the first focuses', async () => {
    let node: string | null = null;
    const send = vi.fn(() => {
      node = 'n9';
      return Promise.resolve(null);
    });
    const focus = vi.fn();
    const press = generateVideosFlow('s5', send, () => node, focus);
    await press();
    await press();
    expect(send).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith('n9');
  });

  it('a refusal rejects to the caller and a later press tries again', async () => {
    const send = vi.fn(() => Promise.reject(new Error('preflight_failed: not_approved: approve the scene before generating videos')));
    const press = generateVideosFlow('s5', send, () => null, vi.fn());
    await expect(press()).rejects.toThrow('not_approved');
    await expect(press()).rejects.toThrow('not_approved');
    expect(send).toHaveBeenCalledTimes(2);
  });
});
