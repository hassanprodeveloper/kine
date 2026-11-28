import { AppSettingsSchema, type AppSnapshot } from '@kine/schema';
import type { Frame, KineClient } from '@kine/schema/client';
import { describe, expect, it } from 'vitest';
import { connectStore, flagOn, loadAppSnapshot, screenFor } from './app-snapshot';
import { createKineStore } from './index';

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
      return snaps.shift();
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

  it('routes to home once onboarding completed; flag read from merged dev.flags', async () => {
    const store = createKineStore();
    const { client } = fakeClient([snapshot({ 'onboarding.completedAt': 1, 'dev.flags': { thinPath: true } })]);
    await loadAppSnapshot(client, store);
    expect(store.getState().ui.screen).toBe('home');
    expect(flagOn(store.getState(), 'thinPath')).toBe(true);
  });

  it('flag off by default', async () => {
    const store = createKineStore();
    expect(flagOn(store.getState(), 'thinPath')).toBe(false);
    await loadAppSnapshot(fakeClient([snapshot()]).client, store);
    expect(flagOn(store.getState(), 'thinPath')).toBe(false);
    expect(screenFor(snapshot().settings)).toBe('onboarding');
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
      ['subscribe', 'app', 7],
      ['unsubscribe', 'app'],
      ['query', 'app.snapshot'],
      ['subscribe', 'app', 20],
    ]);
    c.dispose();
  });
});
