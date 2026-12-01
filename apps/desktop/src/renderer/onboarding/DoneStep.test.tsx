import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';

// No DOM: hooks are replaced so DoneStep can be called and the handlers it hands to its view run (O2: Open Kine completes once).
const slots: unknown[] = [];
let cursor = 0;
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useEffect: () => undefined,
    useRef: (init: unknown) => {
      const k = cursor++;
      if (!(k in slots)) slots[k] = { current: init };
      return slots[k];
    },
    useState: (init: unknown) => {
      const k = cursor++;
      if (!(k in slots)) slots[k] = init;
      return [slots[k], (v: unknown) => void (slots[k] = v)];
    },
  };
});
vi.mock('../store', () => ({ useKine: (sel: (s: unknown) => unknown) => sel({ app: { llm: { installed: true, compatibility: 'ok', auth: 'signed_in' }, settings: { projectsRoot: '/k' } } }) }));

import { DoneStep, DoneStepView } from './DoneStep';

describe('DoneStep Open Kine', () => {
  it('calls onboarding.complete once, then opens Home', async () => {
    slots.length = 0;
    cursor = 0;
    const command = vi.fn(async () => ({}));
    const onFinished = vi.fn();
    const out = DoneStep({ client: { command, query: vi.fn() } as never, onFinished }) as ReactElement<Record<string, unknown>>;
    expect(out.type).toBe(DoneStepView);
    const open = out.props['onOpen'] as () => void;
    open();
    open();
    await new Promise((r) => setTimeout(r, 0));
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('onboarding.complete', {});
    expect(onFinished).toHaveBeenCalledWith(null);
  });
});
