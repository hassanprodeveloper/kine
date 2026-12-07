import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TakeStrip, { kindLabel, nextIndex } from './TakeStrip';

const takes = [
  { id: 'a', number: 1, kind: 'draft' as const },
  { id: 'b', number: 2, kind: 'final' as const },
  { id: 'c', number: 3, kind: 'standard' as const },
];

describe('TakeStrip', () => {
  it('renders a kit GridList named Takes with the selected k-take outlined, its number and Draft or Final', () => {
    const out = renderToStaticMarkup(<TakeStrip takes={takes} selectedId="b" onSelect={() => undefined} />);
    expect(out).toContain('role="grid"');
    expect(out).toContain('aria-label="Takes"');
    expect(out).toContain('data-testid="take-strip"');
    expect(out.match(/class="[^"]*\bk-take k-take--selected\b[^"]*"/g)).toHaveLength(1);
    expect(out.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(out).toMatch(/k-take k-take--selected[^>]*>.*?Take 2.*?Final/s);
    expect(out).toContain('Take 1');
    expect(out).toContain('Draft');
  });
  it('only the selected take is in the tab order', () => {
    const out = renderToStaticMarkup(<TakeStrip takes={takes} selectedId="b" onSelect={() => undefined} />);
    expect(out.match(/tabindex="0"/g)).toHaveLength(1);
  });
  it('arrow keys move between takes and stop at the ends', () => {
    expect([nextIndex('ArrowRight', 0, 3), nextIndex('ArrowRight', 2, 3), nextIndex('ArrowLeft', 0, 3), nextIndex('ArrowLeft', 2, 3)]).toEqual([1, 2, 0, 1]);
    expect([nextIndex('Home', 2, 3), nextIndex('End', 0, 3), nextIndex('a', 0, 3), nextIndex('ArrowRight', 0, 0)]).toEqual([0, 2, null, null]);
  });
  it('labels draft and final', () => {
    expect([kindLabel('draft'), kindLabel('final'), kindLabel('standard')]).toEqual(['Draft', 'Final', 'Final']);
  });
});
