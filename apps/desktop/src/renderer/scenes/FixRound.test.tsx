import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { SceneFixRoundQuoteResult } from '@kine/schema';
import { EMPTY_TEXT, FixRoundView, INITIAL_FIX_ROUND, NOT_READY_TEXT, QUOTE_CHANGED_TEXT, fixRoundController, type FixRoundState } from './FixRound';

vi.mock('../kine', () => ({ getKine: () => ({}) }));
const quote = { amount: 4, unit: 'credits', confidence: 'exact', items: [] } as never;
const full = (over: Partial<SceneFixRoundQuoteResult> = {}): SceneFixRoundQuoteResult => ({
  items: [{ takeId: 't1', shotId: 'shot-aaaa', issueIds: ['i1', 'i2'] }, { takeId: 't2', shotId: 'shot-bbbb', issueIds: ['i3'] }],
  needsYou: [{ takeId: 't3', shotId: 'shot-cccc', rung: 'reference_swap' }],
  quote,
  openRound: null,
  ...over,
});
const setup = (q: SceneFixRoundQuoteResult, over: Record<string, unknown> = {}) => {
  const bridge = {
    loadQuote: vi.fn().mockResolvedValue(q),
    run: vi.fn().mockResolvedValue({}),
    recheck: vi.fn().mockResolvedValue({}),
    ...over,
  };
  let last: FixRoundState = INITIAL_FIX_ROUND;
  const ctl = fixRoundController('s1', bridge as never, (s) => (last = s));
  return { bridge, ctl, state: () => last };
};
const view = (state: FixRoundState) =>
  renderToStaticMarkup(<FixRoundView state={state} opened onOpen={() => undefined} onAskRun={() => undefined} onCancel={() => undefined} onConfirm={() => undefined} onRecheck={() => undefined} />);

describe('fix round (RV-10)', () => {
  it('open loads the quote once and lists items, needs-you rows and the quote', async () => {
    const t = setup(full());
    await t.ctl.open();
    expect(t.bridge.loadQuote).toHaveBeenCalledTimes(1);
    const html = view(t.state());
    expect(html).toContain('2 issues');
    expect(html).toContain('Swap a reference');
    expect(html).toContain('4 credits');
    expect(html).toContain('Run fix round');
  });

  it('Run sends the exact takeIds and expectedQuote only after confirm', async () => {
    const t = setup(full());
    await t.ctl.open();
    t.ctl.askRun();
    expect(t.bridge.run).not.toHaveBeenCalled();
    await t.ctl.confirm();
    expect(t.bridge.run).toHaveBeenCalledWith({ sceneId: 's1', takeIds: ['t1', 't2'], expectedQuote: quote });
  });

  it('Cancel sends nothing', async () => {
    const t = setup(full());
    await t.ctl.open();
    t.ctl.askRun();
    t.ctl.cancel();
    expect(t.bridge.run).not.toHaveBeenCalled();
    expect(t.state().confirming).toBe(false);
  });

  it('a quote_changed refusal reloads and shows the message', async () => {
    const t = setup(full(), { run: vi.fn().mockRejectedValue(new Error('quote_changed: 5 credits')) });
    await t.ctl.open();
    t.ctl.askRun();
    await t.ctl.confirm();
    expect(t.bridge.loadQuote).toHaveBeenCalledTimes(2);
    expect(t.state().message).toBe(QUOTE_CHANGED_TEXT);
    expect(view(t.state())).toContain('The price changed.');
  });

  it('an open round shows running and Re-check, which sends the round id and reloads', async () => {
    const t = setup(full({ openRound: { roundId: 'r1', takeIds: ['n1'] } }));
    await t.ctl.open();
    const html = view(t.state());
    expect(html).toContain('Fix round running');
    expect(html).toContain('Re-check');
    expect(html).not.toContain('>Run fix round<');
    await t.ctl.recheck();
    expect(t.bridge.recheck).toHaveBeenCalledWith({ sceneId: 's1', roundId: 'r1' });
    expect(t.bridge.loadQuote).toHaveBeenCalledTimes(2);
  });

  it('not_ready shows the wait message; already_rechecked just reloads', async () => {
    const a = setup(full({ openRound: { roundId: 'r1', takeIds: [] } }), { recheck: vi.fn().mockRejectedValue(new Error('not_ready: x')) });
    await a.ctl.open();
    await a.ctl.recheck();
    expect(a.state().message).toBe(NOT_READY_TEXT);
    const b = setup(full({ openRound: { roundId: 'r1', takeIds: [] } }), { recheck: vi.fn().mockRejectedValue(new Error('already_rechecked: x')) });
    await b.ctl.open();
    await b.ctl.recheck();
    expect(b.state().message).toBeNull();
    expect(b.bridge.loadQuote).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state with no items', async () => {
    const t = setup(full({ items: [], needsYou: [] }));
    await t.ctl.open();
    const html = view(t.state());
    expect(html).toContain(EMPTY_TEXT);
    expect(html).not.toContain('Run fix round');
  });
});
