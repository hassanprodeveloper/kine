import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { isStyleEmpty, StyleFields, toStyleDraft } from './style-fields';
import { nodeTypeForFile, nodeTypes } from '../canvas/nodeTypes';

describe('style fields (W1: no Style node)', () => {
  it('the canvas has no `style` node type and this file is not a node file', () => {
    expect('style' in nodeTypes).toBe(false);
    expect(nodeTypeForFile('../nodes/style-fields.tsx')).toBeUndefined();
  });

  it('draft helpers read the five stored fields and ignore the rest', () => {
    expect(toStyleDraft({ lens: '35mm', other: 'x', palette: 3 })).toEqual({ lens: '35mm', lighting: '', palette: '', filmLook: '', freeText: '' });
    expect(isStyleEmpty(null)).toBe(true);
    expect(isStyleEmpty({ lens: ' ' })).toBe(true);
    expect(isStyleEmpty({ lens: '35mm' })).toBe(false);
  });

  it('shows the five fields with the stored value', () => {
    const out = renderToStaticMarkup(<StyleFields draft={{ ...toStyleDraft(null), lens: '35mm' }} onChange={() => undefined} />);
    for (const t of ['Lens', 'Lighting', 'Palette', 'Film look', 'Free text']) expect(out).toContain(t);
    expect(out).toContain('value="35mm"');
  });
});
