import { AppSettingsSchema, type AppSnapshot } from '@kine/schema';
import type { Frame, KineClient } from '@kine/schema/client';
import { describe, expect, it } from 'vitest';
import { connectStore, loadAppSnapshot, screenFor } from './app-snapshot';
import { createKineStore, reopenSetup, skipSetup } from './index';

const snapshot = (over: Partial<AppSnapshot['settings']> = {}): AppSnapshot => ({
  settings: { ...AppSettingsSchema.parse({}), ...over },
  providers: [],
  llm: null,
  connectivity: null,
  lastSeq: 7,
});

function fakeClient(snaps: AppSnapshot[]) {
  const calls: unknown[][] = [];
  let onFrame: ((f: Frame) => void) | undefined;
  let onReset: (() => void) | undefined;
  const client = {
    query: async (type: string) => {
      calls.push(['query', type]);
      return type === 'llm.usageLimits' ? null : snaps.shift();
    },
    command: async () => undefined,
    subscribe: (stream: string, after: number | null, f: (f: Frame) => void, r?: () => void) => {
      calls.push(['subscribe', stream, after]);
      onFrame = f;
      onReset = r;
      return () => calls.push(['unsubscribe', stream]);
    },
  } as unknown as KineClient;
  return { client, calls, frame: (f: Frame) => onFrame?.(f), reset: () => onReset?.() };
}

describe('loadAppSnapshot', () => {
  it('loads settings, lastSeq and routes first run to onboarding', async () => {
    const store = createKineStore();
    const { client } = fakeClient([snapshot()]);
    await loadAppSnapshot(client, store);
    const s = store.getState();
    expect(s.app.loaded).toBe(true);
    expect(s.streams['app']).toBe(7);
    expect(s.ui.screen).toBe('onboarding');
  });

  it('routes to home once onboarding completed', async () => {
    const store = createKineStore();
    const { client } = fakeClient([snapshot({ 'onboarding.completedAt': 1 })]);
    await loadAppSnapshot(client, store);
    expect(store.getState().ui.screen).toBe('home');
  });

  it('routes a first run to onboarding', () => {
    expect(screenFor(snapshot().settings)).toBe('onboarding');
  });
});

describe('Skip for now (O3, Q26)', () => {
  it('screenFor keeps Home for a skipped session and shows setup otherwise', () => {
    expect(screenFor(snapshot().settings)).toBe('onboarding');
    expect(screenFor(snapshot().settings, false)).toBe('onboarding');
    expect(screenFor(snapshot().settings, true)).toBe('home');
    expect(screenFor(snapshot({ 'onboarding.completedAt': 1 }).settings, false)).toBe('home');
  });
  it('skipSetup shows Home, leaves onboarding.completedAt null, and a later snapshot keeps Home', async () => {
    const store = createKineStore();
    const { client } = fakeClient([snapshot(), snapshot()]);
    await loadAppSnapshot(client, store);
    expect(store.getState().ui.screen).toBe('onboarding');
    skipSetup(store);
    expect(store.getState().ui.screen).toBe('home');
    expect(store.getState().ui.setupSkipped).toBe(true);
    await loadAppSnapshot(client, store);
    expect(store.getState().ui.screen).toBe('home');
    expect(store.getState().app.settings?.['onboarding.completedAt']).toBeNull();
  });
  it('reopenSetup clears the flag and shows setup; the next snapshot keeps setup', async () => {
    const store = createKineStore();
    const { client } = fakeClient([snapshot()]);
    skipSetup(store);
    reopenSetup(store);
    expect(store.getState().ui).toMatchObject({ screen: 'onboarding', setupSkipped: false });
    await loadAppSnapshot(client, store);
    expect(store.getState().ui.screen).toBe('onboarding');
  });
});

describe('connectStore', () => {
  it('subscribes app from lastSeq and re-snapshots on reset', async () => {
    const store = createKineStore();
    const f = fakeClient([snapshot(), { ...snapshot(), lastSeq: 20 }]);
    const c = connectStore(f.client, store);
    await c.ready;
    f.frame({ stream: 'app', fromSeq: 8, toSeq: 8, events: [{ seq: 8, ts: 1, type: 'llm.status', entityId: 'x', data: { backend: 'claude-cli', installed: false } }] });
    expect(store.getState().app.llm?.installed).toBe(false);
    f.reset();
    await new Promise((r) => setTimeout(r, 0));
    expect(f.calls).toEqual([
      ['query', 'app.snapshot'],
      ['query', 'llm.usageLimits'],
      ['subscribe', 'app', 7],
      ['unsubscribe', 'app'],
      ['query', 'app.snapshot'],
      ['query', 'llm.usageLimits'],
      ['subscribe', 'app', 20],
    ]);
    c.dispose();
  });
});
