// V13-T08: the generation form from two fixture manifests. No DOM here: the element tree is expanded by hand and handlers are called.
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ModelManifest } from '@kine/schema';
import { draftQuoteLines, DraftFirstCheck, droppedKeys, generateCard, GenerationForm, hasNativeDraft, quoteCard, ruleProblems } from './GenerationForm';

const p = (o: Record<string, unknown>) => ({ providerField: 'f', ...o });
const A = {
  displayName: 'Alpha',
  rules: [{ id: 'r1', if: { param: 'resolution', eq: '1080p' }, require: { param: 'seed', gt: 0 }, severity: 'block', message: 'Seed must be above 0 at 1080p' }],
  params: [
    p({ key: 'resolution', type: 'enum', label: 'Resolution', default: '720p', options: [{ value: '720p', label: '720p' }, { value: '1080p', label: '1080p' }] }),
    p({ key: 'fps', type: 'int', label: 'Frame rate', default: 24, min: 12, max: 60 }),
    p({ key: 'guidance', type: 'number', label: 'Guidance', default: 1.5, min: 0, max: 10, step: 0.5 }),
    p({ key: 'audio', type: 'bool', label: 'Audio', default: true }),
    p({ key: 'negative', type: 'string', label: 'Negative prompt', default: '' }),
    p({ key: 'seed', type: 'int', label: 'Seed', default: 0, group: 'advanced' }),
    p({ key: 'locked', type: 'int', label: 'Locked', default: 1, fixed: true }),
    p({ key: 'engine', type: 'int', label: 'Engine', default: 1, hidden: true }),
    p({ key: 'hd_boost', type: 'bool', label: 'HD boost', default: false, showWhen: { param: 'resolution', eq: '1080p' } }),
  ],
} as unknown as ModelManifest;
const B = { displayName: 'Beta', rules: [], params: [p({ key: 'resolution', type: 'enum', label: 'Resolution', default: '480p', options: [{ value: '480p', label: '480p' }] })] } as unknown as ModelManifest;

/** Every element of the tree; the form's own function components are expanded, kit controls (Select, Switch, ...) are kept as elements so their props can be called. */
const KIT = new Set(['Select', 'Switch', 'TextField', 'NumberField', 'Checkbox', 'Button', 'Disclosure', 'DisclosureHeader', 'DisclosurePanel', 'SelectItem']);
function hosts(node: ReactNode, out: ReactElement<Record<string, unknown>>[] = []): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) node.forEach((n) => hosts(n, out));
  else if (isValidElement(node)) {
    const el = node as ReactElement<Record<string, unknown>>;
    if (typeof el.type === 'function' && !KIT.has(el.type.name)) hosts((el.type as (x: unknown) => ReactNode)(el.props), out);
    else {
      out.push(el);
      hosts(el.props['children'] as ReactNode, out);
    }
  }
  return out;
}
const html = (m: ModelManifest, settings = {}) => renderToStaticMarkup(<GenerationForm manifest={m} settings={settings} onChange={() => undefined} />);

describe('GenerationForm', () => {
  it('renders every editable param with its label, options and bounds', () => {
    const h = html(A);
    for (const w of ['Resolution', '1080p', 'Frame rate', 'Guidance', 'role="switch"', 'Negative prompt', 'type="text"', 'More options', 'Seed']) expect(h).toContain(w);
  });
  it('omits fixed and hidden params', () => {
    const h = html(A);
    expect(h).not.toContain('Locked');
    expect(h).not.toContain('Engine');
  });
  it('shows a showWhen field only while its condition holds', () => {
    expect(html(A)).not.toContain('HD boost');
    expect(html(A, { resolution: '1080p' })).toContain('HD boost');
  });
  it('shows a rule violation inline and disables nothing', () => {
    const h = html(A, { resolution: '1080p', seed: 0 });
    expect(h).toContain('Seed must be above 0 at 1080p');
    expect(h).not.toContain('disabled');
    expect(ruleProblems(A, (k) => ({ resolution: '1080p', seed: 5 })[k as 'seed'])).toEqual([]);
  });
  it('lists the saved settings a model switch drops', () => {
    expect(droppedKeys(B, { resolution: '480p', fps: 30 })).toEqual(['fps']);
    expect(html(B, { resolution: '480p', fps: 30 })).toContain('fps: not supported by Beta');
    expect(html(A, { resolution: '720p' })).not.toContain('not supported');
  });
  it('a change calls onChange once with the typed value', () => {
    const onChange = vi.fn();
    const tree = hosts(<GenerationForm manifest={A} settings={{}} onChange={onChange} />);
    const el = (label: string) => tree.find((e) => e.props['aria-label'] === label)!.props;
    (el('Frame rate')['onChange'] as (v: number) => void)(30);
    (el('Audio')['onChange'] as (v: boolean) => void)(false);
    (el('Resolution')['onSelectionChange'] as (k: string) => void)('1080p');
    expect(el('Frame rate')).toMatchObject({ minValue: 12, maxValue: 60, step: 1 });
    expect(el('Guidance')).toMatchObject({ step: 0.5 });
    (el('Frame rate')['onChange'] as (v: number) => void)(NaN);
    expect(onChange.mock.calls).toEqual([['fps', 30], ['audio', false], ['resolution', '1080p']]);
  });
});

describe('Draft first (V4-T11, DL-115)', () => {
  const q = { amount: 3, unit: 'credits', confidence: 'estimate' as const, items: [{ label: 'Draft', amount: 1, unit: 'credits', confidence: 'estimate' as const }, { label: 'Final', amount: 2, unit: 'credits', confidence: 'estimate' as const }] };
  const client = () => ({ query: vi.fn(() => Promise.resolve(q)), command: vi.fn(() => Promise.resolve({})) });
  it('sends draft only when the box differs from the project default; quote and generate agree', async () => {
    const c = client();
    await quoteCard(c, 'c1', false, true, 'project:p');
    await generateCard(c, 'c1', false, true, 'project:p');
    await generateCard(c, 'c1', true, true, 'project:p');
    expect(c.query).toHaveBeenCalledWith('card.quote', { cardId: 'c1', draft: false }, 'project:p');
    expect(c.command.mock.calls).toEqual([['card.generate', { cardId: 'c1', draft: false }, 'project:p'], ['card.generate', { cardId: 'c1' }, 'project:p']]);
  });
  it('quote shows draft and final lines when on, one total when off', () => {
    expect(draftQuoteLines(q, true)).toEqual(['Draft: ~1 credits', 'Final: ~2 credits']);
    expect(draftQuoteLines(q, false)).toEqual(['~3 credits']);
  });
  it('the box is checked and shows lines; a model without native draft hides it', () => {
    const html = renderToStaticMarkup(<DraftFirstCheck checked onChange={() => undefined} lines={['Draft: ~1 credits']} />);
    expect(html).toContain('Draft first');
    expect(html).toContain('checked');
    expect(html).toContain('Make a cheap draft first, then finalize the one you like.');
    expect(html).toContain('Draft: ~1 credits');
    expect(hasNativeDraft({ capabilities: { draft: { kind: 'native' } } } as unknown as ModelManifest)).toBe(true);
    expect(hasNativeDraft({ capabilities: { draft: { kind: 'none' } } } as unknown as ModelManifest)).toBe(false);
  });
  it('unchecking calls onChange(false)', () => {
    const onChange = vi.fn();
    const box = hosts(<DraftFirstCheck checked onChange={onChange} />).find((e) => typeof e.type === 'function' && e.type.name === 'Checkbox')!;
    (box.props['onChange'] as (v: boolean) => void)(false);
    expect(onChange).toHaveBeenCalledWith(false);
  });
});
