// V13-T12. No DOM library is installed (owner rule: no e2e), so `document` is a Node EventTarget and React's effect hooks
// run through a tiny harness; the roots are plain objects with `contains`.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ cleanups: [] as Array<(() => void) | void> }));
vi.mock('react', () => ({
  useRef: <T,>(v: T) => ({ current: v }),
  useEffect: (fn: () => (() => void) | void) => {
    h.cleanups.push(fn());
  },
}));

import { attachDismiss, useDismiss } from './useDismiss';

const el = (...kids: object[]) => ({ contains: (n: unknown) => kids.includes(n as object) || n === undefined });
const inside = {};
const outside = {};
const root = { current: { contains: (n: unknown) => n === inside } as Element };
let doc: EventTarget;
const down = (target: object): void => {
  const e = new Event('pointerdown');
  Object.defineProperty(e, 'target', { value: target });
  doc.dispatchEvent(e);
};
const key = (k: string): void => {
  const e = new Event('keydown');
  Object.defineProperty(e, 'key', { value: k });
  doc.dispatchEvent(e);
};
const mount = (active: boolean, fn: () => void, opts?: Parameters<typeof useDismiss>[3]): (() => void) => {
  useDismiss(root, active, fn, opts);
  const c = h.cleanups.pop();
  return typeof c === 'function' ? c : () => undefined;
};

beforeEach(() => {
  doc = new EventTarget();
  vi.stubGlobal('document', doc);
  h.cleanups.length = 0;
});
afterEach(() => vi.unstubAllGlobals());

describe('useDismiss', () => {
  it('closes on a pointer-down outside, not inside', () => {
    const fn = vi.fn();
    mount(true, fn);
    down(inside);
    expect(fn).not.toHaveBeenCalled();
    down(outside);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('closes on Escape, not on another key', () => {
    const fn = vi.fn();
    mount(true, fn);
    key('a');
    expect(fn).not.toHaveBeenCalled();
    key('Escape');
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('removes its handlers on unmount and listens to nothing while inactive', () => {
    const fn = vi.fn();
    const off = mount(true, fn);
    off();
    down(outside);
    key('Escape');
    mount(false, fn);
    down(outside);
    expect(fn).not.toHaveBeenCalled();
  });
  it('the opener (an `also` root) does not count as outside', () => {
    const opener = {};
    const fn = vi.fn();
    mount(true, fn, { also: [{ current: el(opener) as unknown as Element }] });
    down(opener);
    expect(fn).not.toHaveBeenCalled();
  });
  it('escape: false leaves Escape to the component', () => {
    const fn = vi.fn();
    mount(true, fn, { escape: false });
    key('Escape');
    expect(fn).not.toHaveBeenCalled();
    down(outside);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

// One test per overlay kind, with the arguments that kind's component passes.
describe('overlay kinds', () => {
  it('menu (Sidebar, Running, Usage, card menu, Composer chips): outside click closes', () => {
    const close = vi.fn();
    mount(true, close);
    down(outside);
    expect(close).toHaveBeenCalled();
  });
  it('drop-down (AddProvider select, ModelChip, SkillPicker): outside click closes, its own Esc is left alone', () => {
    const close = vi.fn();
    mount(true, close, { escape: false });
    down(outside);
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('tooltip: dismissed by outside pointer-down and Esc only while the pointer or focus is near it', () => {
    const hide = vi.fn();
    mount(false, hide); // not near: no listener
    down(outside);
    key('Escape');
    expect(hide).not.toHaveBeenCalled();
    mount(true, hide); // near and not yet dismissed
    key('Escape');
    expect(hide).toHaveBeenCalledTimes(1);
  });
  it('popover (RunningMenu, UsageMenu): outside click and Esc close', () => {
    const close = vi.fn();
    mount(true, close);
    down(outside);
    key('Escape');
    expect(close).toHaveBeenCalledTimes(2);
  });
  it('modal: a backdrop click closes a clean dialog and not a dirty one, whose Cancel still closes it', () => {
    const close = vi.fn();
    mount(true, close, { escape: false }); // Dialog passes `!dirty`
    down(outside);
    expect(close).toHaveBeenCalledTimes(1);
    const dirty = vi.fn();
    mount(false, dirty, { escape: false });
    down(outside);
    expect(dirty).not.toHaveBeenCalled();
    dirty(); // the Cancel button calls onClose directly
    expect(dirty).toHaveBeenCalledTimes(1);
  });
});

describe('attachDismiss', () => {
  it('works on any EventTarget and returns the remover', () => {
    const t = new EventTarget();
    const fn = vi.fn();
    const off = attachDismiss(t as never, () => [null], fn);
    const e = new Event('pointerdown');
    Object.defineProperty(e, 'target', { value: outside });
    t.dispatchEvent(e);
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    t.dispatchEvent(e);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
