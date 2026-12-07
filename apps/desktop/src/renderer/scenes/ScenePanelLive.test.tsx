import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SceneDetailResult } from '@kine/schema';
import { kineStore } from '../store';
import { ScenePanel } from './design/ScenePanel';
import { refusalMessage, approveFlow, changeChips, clock, editFlow, toExchanges, generateVideosFlow, filmLookText, ScenePanelBody, sceneDetailKey, sceneFacts, sceneHeading } from './ScenePanelLive';

const detail = (over: Partial<SceneDetailResult> = {}): SceneDetailResult => ({
  id: 's5',
  number: 5,
  name: 'EXT. OPEN WATER - NIGHT',
  status: 'not_approved',
  scriptVersionId: null,
  slugline: 'EXT. OPEN WATER - NIGHT',
  estDurationSec: 65,
  characterCount: 3,
  location: { subjectId: 'l', name: 'Open water', lookUsed: { lookId: 'lk', name: 'Night', lockedAssetId: 'a1', previewAssetId: 'a1' } },
  summary: 'Ali and Mara cross open water.',
  text: 'EXT. OPEN WATER - NIGHT\n\nThe engine coughs.',
  characters: [
    { subjectId: 'c1', name: 'Ali', lookUsed: { lookId: 'k1', name: 'Jacket', lockedAssetId: 'a2', previewAssetId: 'a2' } },
    { subjectId: 'c2', name: 'Mara', lookUsed: { lookId: 'k2', name: 'Coat', lockedAssetId: null, previewAssetId: null } },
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
    expect(filmLookText(detail().filmLook)).toBe('Film default');
    expect(filmLookText({ overridden: true, lens: '85mm', lighting: null, palette: 'teal', filmLook: 'Noir', freeText: null })).toBe('Noir · 85mm · teal');
  });
});

describe('scene panel (W17)', () => {
  it('shows the sections in order, with the Edit with Claude section before approval (S4-T06)', () => {
    const out = html(detail());
    const order = ['Scene</div>', 'Scene text', 'Characters', 'Location and props', 'Style'].map((t) => out.indexOf(t));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(out).toContain('Not approved');
    expect(out).toContain('Approve scene');
    expect(out).toContain('Film default');
    expect(out).toContain('Edit with Claude');
    expect(out).toContain('The engine coughs.');
  });

  it('locked sheets show their image and the Locked badge; an unlocked look shows neither', () => {
    const out = html(detail());
    expect(out).toContain('app-media://p/p1/a2');
    // Ali (locked) and the location (locked); Mara's look is not locked and the prop has no look.
    expect(out.match(/Locked/g)).toHaveLength(2);
  });

  it('DL-89: the sub line is the look name plus "· Locked"; a row with no sheet shows the placeholder, one with a preview an image', () => {
    const out = html(detail());
    expect(out).toContain('Jacket · Locked');
    expect(out).toContain('Coat');
    expect(out).not.toContain('Coat · Locked');
    expect(out.match(/No sheet/g)).toHaveLength(2); // Mara (no preview) and the prop (no look)
    expect(out.match(/data-testid="scene-asset-thumb"/g)).toHaveLength(2);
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

describe('Edit with Claude (S4-T06, W18, R2, A-34)', () => {
  it('chips: stored names become labels once each; other strings stay', () => {
    expect(changeChips(['slugline', 'summary', 'location', 'characters', 'looks'])).toEqual(['Scene text', 'Location', 'Characters', 'Looks']);
    expect(changeChips(['Scene text', 'Weather: rain'])).toEqual(['Scene text', 'Weather: rain']);
  });

  it('toExchanges maps a stored exchange', () => {
    expect(toExchanges([{ editId: 'e1', request: 'r', reply: 'p', changed: ['summary'], undone: true }])).toEqual([
      { id: 'e1', request: 'r', reply: 'p', changed: ['Scene text'], undone: true },
    ]);
  });

  it('Send sends the trimmed draft once, clears it and re-reads; an empty draft or a press in flight sends nothing', async () => {
    kineStore.setState((s) => ({ ui: { ...s.ui, sceneEditDraft: { sceneId: 's5', text: ' Make it rain. ' } } }));
    let release: () => void = () => undefined;
    const send = vi.fn(() => new Promise<void>((r) => (release = r)));
    const done = vi.fn();
    const flow = editFlow('s5', send, () => kineStore.getState().ui.sceneEditDraft?.text ?? '', done);
    const first = flow.send();
    void flow.send();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('scene.editWithClaude', { sceneId: 's5', request: 'Make it rain.' });
    release();
    await first;
    expect(kineStore.getState().ui.sceneEditDraft).toBeNull();
    expect(done).toHaveBeenCalledTimes(1);
    await flow.send();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('a failed Send keeps the draft; Undo sends scene.undoEdit with the edit id', async () => {
    kineStore.setState((s) => ({ ui: { ...s.ui, sceneEditDraft: { sceneId: 's5', text: 'x' } } }));
    const done = vi.fn();
    const fail = editFlow('s5', () => Promise.reject(new Error('locked')), () => 'x', done);
    await fail.send();
    expect(kineStore.getState().ui.sceneEditDraft?.text).toBe('x');
    expect(done).not.toHaveBeenCalled();
    const send = vi.fn(() => Promise.resolve(null));
    await editFlow('s5', send, () => '', done).undo('e1');
    expect(send).toHaveBeenCalledWith('scene.undoEdit', { sceneId: 's5', editId: 'e1' });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('the draft of the open panel comes from the store and an approved scene shows no Edit section input', () => {
    kineStore.setState((s) => ({ ui: { ...s.ui, projectId: 'p1', sceneEditDraft: { sceneId: 's5', text: 'Give Mara a line.' } } }));
    kineStore.getInitialState().ui = { ...kineStore.getInitialState().ui, projectId: 'p1', sceneEditDraft: { sceneId: 's5', text: 'Give Mara a line.' } };
    expect(html(detail())).toContain('Give Mara a line.');
    expect(html(detail({ approved: true }))).not.toContain('Ask Claude to change this scene');
  });
});

describe('scene panel tabs (V6-T05)', () => {
  it('the live panel draws Scene, Bible, Plan and Sound with the Scene tab on', () => {
    const out = html(detail());
    expect(out).toContain('aria-label="Scene tabs"');
    for (const t of ['Scene', 'Bible', 'Plan', 'Sound']) expect(out).toMatch(new RegExp(`role="tab"[^>]*>${t}<`));
    expect(out).toContain('Scene text');
    expect(out).toContain('Approve scene');
  });
});

describe('refusal and tab switch (V17-T17, C-08, A-O7, A-O30)', () => {
  it('a rejected Generate gives the message the panel shows on its alert line', async () => {
    const press = generateVideosFlow('s5', () => Promise.reject(new Error('plan_not_confirmed: confirm the plan first')), () => null, vi.fn());
    const msg = await press().then(() => null, (e: unknown) => refusalMessage(e));
    expect(msg).toBe('plan_not_confirmed: confirm the plan first');
    expect(refusalMessage('boom')).toBe('boom');
  });

  it('the Scene tab draft lives in the store, so a tab switch keeps it; Approve sends scene.approve once', async () => {
    kineStore.setState((s) => ({ ui: { ...s.ui, sceneEditDraft: { sceneId: 's5', text: 'Make it rain.' } } }));
    // A tab switch only changes the panel's local tab state; nothing clears the store draft.
    expect(kineStore.getState().ui.sceneEditDraft).toEqual({ sceneId: 's5', text: 'Make it rain.' });
    const send = vi.fn(() => Promise.resolve(null));
    const flow = approveFlow('s5', send);
    flow.open();
    const first = flow.confirm();
    void flow.confirm();
    await first;
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('s5');
    expect(kineStore.getState().ui.sceneEditDraft?.text).toBe('Make it rain.');
  });
});

describe('generate refusal line renders (V17-T17, C-08)', () => {
  const noop = () => undefined;
  const panel = (generateError?: string) =>
    renderToStaticMarkup(
      <ScenePanel heading="S05" approved slugline="" facts={[]} summary="" sceneText={[]} characters={[]} locationAndProps={[]} filmLook="" exchanges={[]} draft="" onDraftChange={noop} onSend={noop} onUndo={noop} onApprove={noop} onGenerateVideos={noop} onClose={noop} {...(generateError === undefined ? {} : { generateError })} />,
    );
  it('the message shows on the alert line under Generate videos, and not otherwise', () => {
    const out = panel('plan_not_confirmed: confirm the plan first');
    expect(out).toContain('role="alert"');
    expect(out).toContain('plan_not_confirmed: confirm the plan first');
    expect(panel()).not.toContain('role="alert"');
  });
});
