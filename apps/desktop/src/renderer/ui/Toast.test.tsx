import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOAST_DURATION_MS, Toast, createToaster } from './Toast';

describe('toast queue (Toast.md)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const make = () =>
    createToaster({
      set: (fn, ms) => setTimeout(fn, ms),
      clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
    });

  it('auto-dismisses a toast without an action after 6 seconds', () => {
    const t = make();
    const listener = vi.fn();
    t.subscribe(listener);
    t.show({ title: 'Drafts ready for review' });
    expect(t.entries().map((e) => e.title)).toEqual(['Drafts ready for review']);
    vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    expect(t.entries()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(t.entries()).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(TOAST_DURATION_MS).toBe(6000);
  });

  it('keeps a toast with an action until it is dismissed', () => {
    const t = make();
    const id = t.show({ title: 'Take deleted', action: { label: 'Act', onAction: () => undefined } });
    vi.advanceTimersByTime(TOAST_DURATION_MS * 10);
    expect(t.entries()).toHaveLength(1);
    t.dismiss(id);
    expect(t.entries()).toHaveLength(0);
  });

  it('dismissing early clears the timer and leaves other toasts', () => {
    const t = make();
    const a = t.show({ title: 'A' });
    t.show({ title: 'B' });
    t.dismiss(a);
    expect(t.entries().map((e) => e.title)).toEqual(['B']);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(TOAST_DURATION_MS);
    expect(t.entries()).toHaveLength(0);
  });
});

describe('Toast renders only k-toast classes', () => {
  const html = (el: React.ReactElement): string => renderToStaticMarkup(el);

  it('title only', () => {
    expect(html(<Toast title="Drafts ready for review" />)).toBe(
      '<div class="k-toast" role="status"><div><div class="k-toast__title">Drafts ready for review</div></div></div>',
    );
  });

  it('title, line and action', () => {
    expect(html(<Toast title="Take deleted" text="S05" action={{ label: 'Act', onAction: () => undefined }} />)).toEqual(
      expect.stringMatching(/^<div class="k-toast" role="status"><div><div class="k-toast__title">Take deleted<\/div><div class="k-toast__text">S05<\/div><\/div><button [^>]*class="react-aria-Button"[^>]*>Act<\/button><\/div>$/),
    );
  });
});
