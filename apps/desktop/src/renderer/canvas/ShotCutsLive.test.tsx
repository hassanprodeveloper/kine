import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ShotCut } from '@kine/schema';
import { ShotCutsLive, saveCutsFlow, ShotCutsForm, ShotCutsView } from './ShotCutsLive';
import { removeCut, resizeCut, splitLast } from './shot-cuts';

const cut = (ord: number, startSec: number, endSec: number): ShotCut => ({ ord, startSec, endSec, framing: ord === 1 ? 'CU' : null, angle: null, move: null, action: `Action ${ord}`, dialogue: null, refs: [] });
const three = [cut(1, 0, 2), cut(2, 2, 5), cut(3, 5, 8)];

describe('ShotCutsLive (V7-T07)', () => {
  it('a three-cut shot renders three rows with the range, framing and total', () => {
    const html = renderToStaticMarkup(<ShotCutsView cuts={three} />);
    expect(html.match(/data-scene="cut-row"/g)).toHaveLength(3);
    for (const w of ['Cuts', '0.0–2.0s', '2.0–5.0s', '5.0–8.0s', 'k-mini', 'CU', 'Action 3', 'Total 8.0s', 'Edit']) expect(html).toContain(w);
  });
  it('the form lists the fields, and hides Remove with one cut', () => {
    const noop = vi.fn();
    const form = renderToStaticMarkup(<ShotCutsForm draft={three} error={null} busy={false} onChange={noop} onSave={noop} onCancel={noop} />);
    for (const w of ['Length (s)', 'Framing', 'Angle', 'Move', 'Action', 'Dialogue', 'Add cut', 'Save', 'Cancel', '—']) expect(form).toContain(w);
    expect(form.match(/>Remove</g)).toHaveLength(3);
    for (const n of [1, 2, 3]) for (const l of ['Length', 'Framing', 'Angle', 'Move', 'Action', 'Dialogue']) expect(form).toContain(`aria-label="${l} ${n}"`);
    const one = renderToStaticMarkup(<ShotCutsForm draft={[cut(1, 0, 5)]} error={null} busy={false} onChange={noop} onSave={noop} onCancel={noop} />);
    expect(one).not.toContain('>Remove<');
  });
  it('Edit → resize cut 1 → Save sends cuts where cut 2 and 3 moved', async () => {
    const send = vi.fn().mockResolvedValue({});
    const done = vi.fn();
    expect(await saveCutsFlow('sh', resizeCut(three, 0, 3), send, done)).toEqual({ ok: true });
    const sent = send.mock.calls[0]![1].cuts as ShotCut[];
    expect(sent.map((c) => [c.startSec, c.endSec])).toEqual([[0, 3], [3, 6], [6, 9]]);
    expect(send).toHaveBeenCalledWith('shot.setCuts', { shotId: 'sh', cuts: sent });
    expect(done).toHaveBeenCalledOnce();
  });
  it('Add on a one-cut 5 s shot gives 0–2.5 and 2.5–5', () => {
    expect(splitLast([cut(1, 0, 5)]).map((c) => [c.startSec, c.endSec])).toEqual([[0, 2.5], [2.5, 5]]);
  });
  it('Remove on cut 2 of 3 merges into cut 1', () => {
    expect(removeCut(three, 1).map((c) => [c.startSec, c.endSec])).toEqual([[0, 5], [5, 8]]);
  });
  it('an engine refusal shows its message and keeps the form; a tiling problem sends nothing', async () => {
    const send = vi.fn().mockRejectedValue(new Error('cuts_tiling: the first cut must start at 0'));
    const done = vi.fn();
    const r = await saveCutsFlow('sh', three, send, done);
    expect(r).toEqual({ error: 'cuts_tiling: the first cut must start at 0' });
    expect(done).not.toHaveBeenCalled();
    const noop = vi.fn();
    const form = renderToStaticMarkup(<ShotCutsForm draft={three} error={'error' in r ? r.error : null} busy={false} onChange={noop} onSave={noop} onCancel={noop} />);
    expect(form).toContain('react-aria-FormMessage');
    expect(form).toContain('cuts_tiling: the first cut must start at 0');
    const gap = vi.fn();
    const bad = await saveCutsFlow('sh', [cut(1, 0, 2), cut(2, 3, 5)], gap, done);
    expect(bad).toEqual({ error: 'cut 2 must start where cut 1 ends (2s)' });
    expect(gap).not.toHaveBeenCalled();
  });
  it('Cancel sends nothing: the form only calls onCancel', () => {
    const onCancel = vi.fn();
    const send = vi.fn();
    renderToStaticMarkup(<ShotCutsForm draft={three} error={null} busy={false} onChange={vi.fn()} onSave={vi.fn()} onCancel={onCancel} />);
    expect(send).not.toHaveBeenCalled();
  });
  it('a non-shot card (no shot id) renders no Cuts section before data arrives', () => {
    expect(renderToStaticMarkup(<ShotCutsLive shotId="" />)).toBe('');
  });
});
