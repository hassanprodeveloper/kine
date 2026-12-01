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

import { ProvidersStep, ProvidersStepView } from './ProvidersStep';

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
