import { describe, expect, it } from 'vitest';
import { quoteLabel, querySchemas, type ModelManifest } from '@kine/schema';
import { discoverQueries } from '../queries/registry';
import { quoteFor } from './quote';

const real = { id: 'seedance-2.5', displayName: 'Seedance' } as ModelManifest;
const demo = { id: 'demo-video', displayName: 'Demo video', demo: true } as unknown as ModelManifest;

describe('quote contract (ST-06)', () => {
  it('demo manifest: demo credits, exact, per take', () => {
    expect(quoteFor([{ label: 'Demo video', manifest: demo, takes: 3 }])).toMatchObject({ amount: 3, unit: 'demo credits', confidence: 'exact' });
  });
  it('real manifest without a sourced price: unknown, label "price unknown"', () => {
    const q = quoteFor([{ label: 'Seedance', manifest: real, takes: 2 }]);
    expect(q).toMatchObject({ amount: null, confidence: 'unknown' });
    expect(quoteLabel(q)).toBe('price unknown');
  });
  it('one unknown line makes the whole quote unknown', () => {
    expect(quoteFor([{ label: 'a', manifest: demo, takes: 1 }, { label: 'b', manifest: real, takes: 1 }]).confidence).toBe('unknown');
  });
  it.each(['card.quote', 'shots.quote', 'sheet.quote'])('%s is discovered with schemas', (t) => {
    expect(discoverQueries().get(t)?.stream).toBe('project');
    expect(querySchemas[t as 'card.quote']).toBeDefined();
  });
});
