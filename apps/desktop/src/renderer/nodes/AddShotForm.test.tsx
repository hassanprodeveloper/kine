import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AddShotForm, defaultModelDurations, durationOptions } from './AddShotForm';

describe('add shot form (C-09, A-V17-T18-1)', () => {
  it('durations come from the manifest: allowed list, else min..max by step', () => {
    expect(durationOptions(null)).toEqual([]);
    expect(durationOptions({ min: 4, max: 10, allowed: [4, 6, 10] })).toEqual([4, 6, 10]);
    expect(durationOptions({ min: 4, max: 8, step: 2 })).toEqual([4, 6, 8]);
  });

  it('uses the default usable video model', () => {
    const m = (id: string, allowed: number[]) => ({ id, displayName: id, modality: 'video', capabilities: { durations: { min: 1, max: 9, allowed, auto: false } } });
    const catalog = { models: [m('a', [4]), m('b', [5, 10])], availability: [{ modelId: 'a', provider: 'p', available: false }, { modelId: 'b', provider: 'p', available: true }], optionSpecs: {} };
    expect(defaultModelDurations(catalog as never, null, null)).toEqual([5, 10]);
  });

  it('renders prompt, duration choices, Add shot and Cancel', () => {
    const out = renderToStaticMarkup(<AddShotForm durations={[5, 10]} onAdd={() => Promise.resolve()} onCancel={() => undefined} />);
    for (const t of ['Prompt', 'Duration', 'value="5"', 'value="10"', 'Add shot', 'Cancel']) expect(out).toContain(t);
  });
});
