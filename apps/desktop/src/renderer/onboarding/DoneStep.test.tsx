import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// No DOM: hooks are replaced so DoneStep can be called and the handlers it hands to its view run (O2: Open Kine completes once).
const slots: unknown[] = [];
const effects: (() => void)[] = [];
let cursor = 0;
vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useEffect: (fn: () => void) => void effects.push(fn),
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
vi.mock('../store', () => ({ useKine: (sel: (s: unknown) => unknown) => sel({ app: { llm: { installed: true, compatibility: 'ok', auth: 'signed_in' }, settings: {} } }) }));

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

  it('reads storage itself on mount, with no root from settings (DL-95)', () => {
    slots.length = 0;
    cursor = 0;
    effects.length = 0;
    const query = vi.fn(async () => ({}));
    DoneStep({ client: { command: vi.fn(), query } as never, onFinished: vi.fn() });
    effects.forEach((f) => f());
    expect(query).toHaveBeenCalledWith('storage.freeSpace', {});
  });
});

/** The opening tag of the Open Kine button, whatever the attribute order. */
const openKine = (html: string): string => html.match(/<button[^>]*data-action="open-kine"[^>]*>/)?.[0] ?? '';

describe('DoneStepView storage row', () => {
  const view = (drive: { path: string; freeBytes: number; totalBytes: number; writable: boolean }) =>
    renderToStaticMarkup(<DoneStepView claude="ready" providers={[{ id: 'byteplus', name: 'BytePlus', state: 'connected' } as never]} drive={drive} />);
  it('warns under 50 GB but keeps Open Kine enabled', () => {
    const html = view({ path: "/Users/hassan/Kine", freeBytes: 10_000_000_000, totalBytes: 500_000_000_000, writable: true });
    expect(html).toContain('Less than 50 GB is free here');
    expect(openKine(html)).not.toMatch(/disabled/);
  });
  it('shows the films folder then "<n> GB free on this drive" (DL-95 (5))', () => {
    expect(view({ path: '/Users/hassan/Kine', freeBytes: 412_000_000_000, totalBytes: 500_000_000_000, writable: true })).toContain('/Users/hassan/Kine</span> · 412 GB free on this drive');
  });
  it('blocks Open Kine when not writable', () => {
    expect(openKine(view({ path: "/Users/hassan/Kine", freeBytes: 412_000_000_000, totalBytes: 500_000_000_000, writable: false }))).toMatch(/disabled/);
  });
});

describe('Reveal data folder (DL-95 (6))', () => {
  it('the storage row has the secondary small button', () => {
    const html = renderToStaticMarkup(<DoneStepView claude="ready" providers={[]} drive={{ path: "/Users/hassan/Kine", freeBytes: 412_000_000_000, totalBytes: 500_000_000_000, writable: true }} />);
    const tag = html.match(/<button[^>]*data-action="reveal-data-folder"[^>]*>/)?.[0] ?? '';
    expect(tag).toContain('data-variant="secondary"');
    expect(tag).toContain('data-size="sm"');
    expect(html).toContain('Reveal data folder');
  });
  it('pressing it sends app.revealDataFolder', () => {
    slots.length = 0;
    cursor = 0;
    const command = vi.fn(async () => ({}));
    const out = DoneStep({ client: { command, query: vi.fn() } as never, onFinished: vi.fn() }) as ReactElement<Record<string, unknown>>;
    (out.props['onRevealDataFolder'] as () => void)();
    expect(command).toHaveBeenCalledWith('app.revealDataFolder', {});
  });
});
