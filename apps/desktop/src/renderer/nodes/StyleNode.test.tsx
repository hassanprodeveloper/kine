import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import StyleNode, { isStyleEmpty, StyleNodeView, toStyleDraft, type StyleNodeViewProps } from './StyleNode';
import { nodeTypeForFile } from '../canvas/nodeTypes';

const empty = toStyleDraft(null);
const base: StyleNodeViewProps = { draft: empty, dirty: false, busy: false, error: null, onChange: () => undefined, onSave: () => undefined };
const html = (over: Partial<StyleNodeViewProps> = {}) => renderToStaticMarkup(<StyleNodeView {...base} {...over} />);
// SSR reads the store's initial state, so the flag is stubbed at the hook (its own selector is tested in dev-flags.test.ts).
const flag = vi.hoisted(() => ({ on: false }));
vi.mock('../store/dev-flags', () => ({ CHARACTERS_FLAG: 'characters', useDevFlag: () => flag.on }));
const setFlag = (on: boolean): void => void (flag.on = on);

describe('StyleNode', () => {
  it('registers as the `style` node type', () => {
    expect(nodeTypeForFile('../nodes/StyleNode.tsx')).toBe('style');
  });

  it('draft helpers read the five stored fields and ignore the rest', () => {
    expect(toStyleDraft({ lens: '35mm', other: 'x', palette: 3 })).toEqual({ lens: '35mm', lighting: '', palette: '', filmLook: '', freeText: '' });
    expect(isStyleEmpty(null)).toBe(true);
    expect(isStyleEmpty({ lens: ' ' })).toBe(true);
    expect(isStyleEmpty({ lens: '35mm' })).toBe(false);
  });

  it('shows the five fields and a disabled Save while nothing changed', () => {
    const out = html();
    for (const t of ['Lens', 'Lighting', 'Palette', 'Film look', 'Free text']) expect(out).toContain(t);
    expect(out).toMatch(/<button[^>]*disabled[^>]*>Save style<\/button>/);
    expect(out).not.toContain('Unsaved');
  });

  it('a changed draft is flagged and can be saved; the stored value shows in its field', () => {
    const out = html({ draft: { ...empty, lens: '35mm' }, dirty: true });
    expect(out).toContain('value="35mm"');
    expect(out).toContain('Unsaved');
    expect(out).not.toMatch(/<button[^>]*disabled[^>]*>Save style<\/button>/);
  });

  it('shows an error as an alert', () => {
    expect(html({ error: 'boom' })).toMatch(/role="alert"[^>]*>.*boom/);
  });

  it('flag off: the node body renders nothing', () => {
    setFlag(false);
    expect(renderToStaticMarkup(<StyleNode />)).toBe('');
  });

  it('flag on: the node body renders', () => {
    setFlag(true);
    expect(renderToStaticMarkup(<StyleNode />)).toContain('data-testid="style-node"');
  });
});
