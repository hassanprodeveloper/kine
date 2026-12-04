import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { QueryMap } from '@kine/schema';
import { INITIAL_PACK, NOTHING_TO_PACK_TEXT, PACK_CHANGED_TEXT, PackView, packController, type PackState } from './PackPreview';

type ScenePackPreviewResult = QueryMap['scene.packPreview']['result'];
vi.mock('../sheets/Dialog', () => ({ Dialog: ({ children }: { children: unknown }) => <div data-dialog>{children as never}</div> }));
vi.mock('../kine', () => ({ getKine: () => ({}) }));
const q = (amount: number) => ({ amount, unit: 'credits', confidence: 'exact', items: [] }) as never;
const full = (over: Partial<ScenePackPreviewResult> = {}): ScenePackPreviewResult => ({
  groups: [
    { shotIds: ['shot-aa01', 'shot-bb02'], durationSec: 15, cuts: 3, modelId: 'm', flags: [] },
    { shotIds: ['shot-cc03'], durationSec: 4, cuts: 1, modelId: 'm', flags: ['fixed', 'too_long', 'too_short', 'duration_not_allowed'] },
  ],
  current: q(8),
  packed: q(5),
  changed: true,
  ...over,
});
const setup = (p: ScenePackPreviewResult, over: Record<string, unknown> = {}) => {
  const bridge = { load: vi.fn().mockResolvedValue(p), pack: vi.fn().mockResolvedValue({}), ...over };
  let last: PackState = INITIAL_PACK;
  const ctl = packController('s1', bridge as never, (s) => (last = s));
  return { bridge, ctl, state: () => last };
};
const view = (state: PackState) =>
  renderToStaticMarkup(<PackView state={state} opened onOpen={() => undefined} onAskPack={() => undefined} onCancel={() => undefined} onConfirm={() => undefined} />);

describe('pack preview (CT-04)', () => {
  it('lists groups, flags and both quotes', async () => {
    const t = setup(full());
    await t.ctl.open();
    const html = view(t.state());
    expect(html).toContain('SHaa01 + SHbb02 · 15 s · 3 cuts');
    for (const s of ['Has takes', 'Too long for the model', 'Shorter than the model allows', 'Length not allowed']) expect(html).toContain(s);
    expect(html).toContain('Now: 8 credits');
    expect(html).toContain('Packed: 5 credits');
    expect(html).toContain('Pack shots');
  });
  it('unchanged shows the empty text and no button', async () => {
    const t = setup(full({ changed: false }));
    await t.ctl.open();
    const html = view(t.state());
    expect(html).toContain(NOTHING_TO_PACK_TEXT);
    expect(html).not.toContain('k-btn--primary');
  });
  it('confirm dialog warns and sends the preview groups, then refetches', async () => {
    const p = full();
    const t = setup(p);
    await t.ctl.open();
    t.ctl.askPack();
    expect(view(t.state())).toContain('replaced by the formatted prompt');
    await t.ctl.confirm();
    expect(t.bridge.pack).toHaveBeenCalledWith({ sceneId: 's1', groups: p.groups });
    expect(t.bridge.load).toHaveBeenCalledTimes(2);
    expect(t.state().confirming).toBe(false);
  });
  it('pack_changed refusal shows the text and refetches', async () => {
    const t = setup(full(), { pack: vi.fn().mockRejectedValue(new Error('pack_changed: x')) });
    await t.ctl.open();
    t.ctl.askPack();
    await t.ctl.confirm();
    expect(t.state().message).toBe(PACK_CHANGED_TEXT);
    expect(t.bridge.load).toHaveBeenCalledTimes(2);
  });
  it('cancel sends nothing', async () => {
    const t = setup(full());
    await t.ctl.open();
    t.ctl.askPack();
    t.ctl.cancel();
    expect(t.bridge.pack).not.toHaveBeenCalled();
    expect(t.state().confirming).toBe(false);
  });
});
