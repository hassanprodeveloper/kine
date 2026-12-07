import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SpendLine, spendText } from './SpendLine';

vi.mock('../kine', () => ({ getKine: () => ({ query: vi.fn() }) }));
const empty = { units: {}, costs: [], takesCounted: 0, takesWithoutUsage: 2 };

describe('scene spend line (U18)', () => {
  it('says "No usage reported" when nothing was reported', () => {
    expect(renderToStaticMarkup(<SpendLine spend={empty} />)).toContain('No usage reported');
  });
  it('lists units and each currency separately', () => {
    expect(spendText({ ...empty, units: { tokens: 150, seconds: 5 }, costs: [{ currency: 'USD', amount: 0.75 }, { currency: 'EUR', amount: 1 }] })).toBe('150 tokens · 5 seconds · 0.75 USD · 1 EUR');
  });
  it('renders nothing while loading', () => {
    expect(renderToStaticMarkup(<SpendLine spend={null} />)).toBe('');
  });
});
