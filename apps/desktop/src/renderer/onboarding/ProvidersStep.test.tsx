import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

// No DOM here: React's state hooks are replaced by a slot array and the store hook by a fixed empty app slice, so the step function
// can be called directly and the props it hands to its view inspected (S6-T10: the held key draft reaches the view and typing reaches the screen).
const slots: unknown[] = [];
let cursor = 0;
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useCallback: (f: unknown) => f,
    useEffect: () => undefined,
    useState: (init: unknown) => {
      const k = cursor++;
      if (!(k in slots)) slots[k] = typeof init === 'function' ? (init as () => unknown)() : init;
      return [slots[k], (v: unknown) => void (slots[k] = typeof v === 'function' ? (v as (o: unknown) => unknown)(slots[k]) : v)];
    },
  };
});
vi.mock('../store', () => ({ useKine: (sel: (s: unknown) => unknown) => sel({ app: { providers: [] } }) }));

import { renderToStaticMarkup } from 'react-dom/server';
import { KeyField, ProvidersStep, ProvidersStepView } from './ProvidersStep';

type El = ReactElement<Record<string, unknown>>;
const find = (node: ReactNode, type: unknown): El | undefined => {
  if (Array.isArray(node)) return node.map((n) => find(n as ReactNode, type)).find((e) => e !== undefined);
  if (!isValidElement(node)) return undefined;
  const e = node as El;
  return e.type === type ? e : find(e.props['children'] as ReactNode, type);
};

describe('ProvidersStep key draft hand-off (O7)', () => {
  it('shows the draft the screen holds and sends typing back to the screen', () => {
    slots.length = 0;
    cursor = 0;
    const onDraft = vi.fn();
    const client = { command: vi.fn(), query: vi.fn() };
    const out = ProvidersStep({ draft: 'held', onDraft, onDone: vi.fn(), client, platform: 'mac' }) as El;
    expect(out.type).toBe(ProvidersStepView);
    const view = find(out, ProvidersStepView) ?? out;
    expect((view.props['drafts'] as Record<string, string>)['byteplus']).toBe('held');
    (view.props['onDraft'] as (id: string, v: string) => void)('byteplus', 'typed');
    expect(onDraft).toHaveBeenCalledWith('typed', 'byteplus');
    expect(client.command).not.toHaveBeenCalled();
  });
});

describe('KeyField (DUX14)', () => {
  it('is a password field with spellcheck off, labelled by the provider name', () => {
    const html = renderToStaticMarkup(<KeyField id="kling" name="Kling" masked={null} draft="" button="Test key" />);
    expect(html).toMatch(/<input\b[^>]*type="password"/);
    expect(html).toMatch(/<input\b[^>]*spellcheck="false"/i);
    expect(html).toContain('Kling key');
  });
  it('a saved key shows read-only and a bad key reads invalid with its help line', () => {
    const html = renderToStaticMarkup(<KeyField id="kling" name="Kling" masked="••••1234" draft="" button="Replace" replace bad help="Key rejected by Kling." />);
    expect(html).toMatch(/<input\b[^>]*readonly/i);
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('Key rejected by Kling.');
  });
  it('Test key is disabled by attribute while testing', () => {
    const html = renderToStaticMarkup(<KeyField id="kling" name="Kling" masked={null} draft="x" button="Testing" testing />);
    expect(/<button\b[^>]*data-action="test-key"[^>]*>/.exec(html)?.[0]).toMatch(/\bdisabled\b/);
  });
});
