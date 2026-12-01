import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConnectivityChangedEvent } from '@kine/schema';
import { createConnectivityMonitor } from './monitor';

const T = ['api.minimax.io', 'api.openai.com'];

function rig() {
  const net = { online: true, reachable: new Set(T) };
  const calls: string[] = [];
  const events: ConnectivityChangedEvent[] = [];
  const m = createConnectivityMonitor({
    timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
    targets: () => T,
    isOnline: () => net.online,
    probe: async (t) => net.reachable.has(t),
    tracker: { pause: (r) => calls.push(`pause:${r}`), resume: () => calls.push('resume') },
    pausedCount: () => 3,
    emit: (e) => events.push(e),
  });
  return { net, calls, events, m };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('connectivity monitor (09 §1-§2, H15)', () => {
  it('net.isOnline() false pauses immediately with reason offline and reports the paused count', () => {
    const r = rig();
    r.net.online = false;
    r.m.netChanged();
    expect(r.calls).toEqual(['pause:offline']);
    expect(r.events.at(-1)).toMatchObject({ device: 'offline', paused: 3 });
  });

  it('resumes only after 5 s of stable connectivity; a relapse restarts the wait', async () => {
    const r = rig();
    r.net.online = false;
    r.m.netChanged();
    r.net.online = true;
    r.m.netChanged();
    expect(r.m.state().device).toBe('recovering');
    await vi.advanceTimersByTimeAsync(4000);
    r.net.online = false;
    r.m.netChanged();
    r.net.online = true;
    r.m.netChanged();
    await vi.advanceTimersByTimeAsync(4999);
    expect(r.calls).toEqual(['pause:offline']);
    await vi.advanceTimersByTimeAsync(1);
    expect(r.calls).toEqual(['pause:offline', 'resume']);
    expect(r.m.state().device).toBe('online');
  });

  it('one failed request never switches the app offline; a failing probe pair marks only that target unreachable', async () => {
    const r = rig();
    r.net.reachable.delete('api.minimax.io');
    r.m.hint('api.minimax.io');
    expect(r.m.state().targets['api.minimax.io']).toBe('suspect');
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.m.state().targets).toEqual({ 'api.minimax.io': 'unreachable', 'api.openai.com': 'reachable' });
    expect(r.calls).toEqual([]);
  });

  it('a suspect target that answers a probe is cleared', async () => {
    const r = rig();
    r.m.hint('api.openai.com');
    await vi.advanceTimersByTimeAsync(2000);
    expect(r.m.state().targets['api.openai.com']).toBe('reachable');
  });

  it('every target unreachable = device offline; recovery needs 3 probes over 5 s and then 5 s stable', async () => {
    const r = rig();
    r.net.reachable.clear();
    T.forEach((t) => r.m.hint(t));
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.calls).toEqual(['pause:offline']);
    r.net.reachable = new Set(T);
    await vi.advanceTimersByTimeAsync(5000); // first probe ok -> recovering
    expect(r.m.state().targets['api.openai.com']).toBe('recovering');
    expect(r.m.state().device).toBe('recovering');
    await vi.advanceTimersByTimeAsync(5000); // stable probes
    expect(r.m.state().targets['api.openai.com']).toBe('reachable');
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.calls).toEqual(['pause:offline', 'resume']);
  });

  it('probes every 5 s for the first minute then every 15 s while unreachable', async () => {
    const r = rig();
    r.net.reachable.clear();
    const probe = vi.fn(async () => false);
    const m = createConnectivityMonitor({
      timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
      targets: () => ['x'],
      isOnline: () => true,
      probe,
      tracker: { pause() {}, resume() {} },
      emit() {},
    });
    m.hint('x');
    await vi.advanceTimersByTimeAsync(5000);
    probe.mockClear();
    await vi.advanceTimersByTimeAsync(60000);
    expect(probe).toHaveBeenCalledTimes(12);
    probe.mockClear();
    await vi.advanceTimersByTimeAsync(30000);
    expect(probe).toHaveBeenCalledTimes(2);
  });
});
