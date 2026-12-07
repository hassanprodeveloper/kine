import { describe, expect, it } from 'vitest';
import { showNotification, type NotifierDeps } from './notifier';

const event = { kind: 'drafts_ready' as const, title: 'Drafts ready', body: 'Scene 12: 8 drafts ready for review', target: { projectId: 'p', sceneId: 's' } };

function rig(focused: boolean) {
  const shown: { title: string; body: string }[] = [];
  const calls: string[] = [];
  let click = () => undefined as void;
  class N {
    constructor(readonly o: { title: string; body: string }) {}
    on(_e: 'click', cb: () => void) { click = cb; }
    show() { shown.push(this.o); }
  }
  const deps: NotifierDeps = {
    Notification: Object.assign(N, { isSupported: () => true }),
    window: () => ({ isFocused: () => focused, isMinimized: () => true, restore: () => void calls.push('restore'), show: () => void calls.push('show'), focus: () => void calls.push('focus') }),
    route: (t) => void calls.push(`route:${t.sceneId}`),
  };
  return { deps, shown, calls, click: () => click() };
}

describe('showNotification', () => {
  it('shows nothing while the window is focused', () => {
    const r = rig(true);
    expect(showNotification(r.deps, event)).toBe(false);
    expect(r.shown).toEqual([]);
  });
  it('shows one notification in the background; a click focuses the window and routes to the target', () => {
    const r = rig(false);
    expect(showNotification(r.deps, event)).toBe(true);
    expect(r.shown).toEqual([{ title: event.title, body: event.body }]);
    r.click();
    expect(r.calls).toEqual(['restore', 'show', 'focus', 'route:s']);
  });
});
