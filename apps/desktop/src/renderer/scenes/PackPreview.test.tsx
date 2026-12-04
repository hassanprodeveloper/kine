import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { QueryMap } from '@kine/schema';
import { commandSchemas } from '@kine/schema';
import { INITIAL_PACK, livePackBridge, NOTHING_TO_PACK_TEXT, PACK_CHANGED_TEXT, PackView, packController, type PackState } from './PackPreview';

type ScenePackPreviewResult = QueryMap['scene.packPreview']['result'];
vi.mock('../sheets/Dialog', () => ({ Dialog: ({ children }: { children: unknown }) => <div data-dialog>{children as never}</div> }));
const command = vi.fn().mockResolvedValue({});
vi.mock('../kine', () => ({ getKine: () => ({ command, query: () => Promise.resolve(livePreview()) }) }));
const U = ['01JABCDEFGHJKMNPQRSTVWXYZ0', '01JABCDEFGHJKMNPQRSTVWXYZ1', '01JABCDEFGHJKMNPQRSTVWXYZ2'];
const SC = '01JABCDEFGHJKMNPQRSTVWXYZ9';
const livePreview = () => ({ groups: [{ shotIds: [U[0], U[1]], durationSec: 10, cuts: 2, modelId: 'm', flags: [] }, { shotIds: [U[2]], durationSec: 5, cuts: 1, modelId: 'm', flags: [] }], current: q(3), packed: q(2), changed: true });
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
    expect(t.bridge.pack).toHaveBeenCalledWith({ sceneId: 's1', groups: [['shot-aa01', 'shot-bb02'], ['shot-cc03']] });
    expect(t.bridge.load).toHaveBeenCalledTimes(2);
    expect(t.state().confirming).toBe(false);
  });
  it('the live bridge sends a scene.pack payload of shot-id groups the command schema accepts', async () => {
    command.mockClear();
    let last: PackState = INITIAL_PACK;
    const ctl = packController(SC, livePackBridge('project:p1'), (s) => (last = s));
    await ctl.open();
    ctl.askPack();
    await ctl.confirm();
    expect(last.message).toBeNull();
    expect(command).toHaveBeenCalledTimes(1);
    const [type, payload, scope] = command.mock.calls[0]!;
    expect([type, scope]).toEqual(['scene.pack', 'project:p1']);
    expect(payload).toEqual({ sceneId: SC, groups: [[U[0], U[1]], [U[2]]] });
    expect(commandSchemas['scene.pack'].payload.safeParse(payload).success).toBe(true);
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
