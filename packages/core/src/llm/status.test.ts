import { describe, expect, it } from 'vitest';
import { AppSettingsSchemas, LlmStatusSchema, type BackendStatus, type LlmStatusEvent } from '@kine/schema';
import { EventLog } from '../events/log';
import { MemoryEventStore } from '../events/memory-store';
import type { LlmBackend } from './backend';
import { LlmStatusService, loginExpiresSoon, toLlmStatus } from './status';

const NOW = Date.parse('2026-12-01T00:00:00Z');
const bs = (o: Partial<BackendStatus> = {}): BackendStatus => ({
  backend: 'claude-cli',
  status: 'installed',
  version: '2.1.330',
  path: '/c',
  source: 'override',
  missingFlags: [],
  elapsedMs: 1,
  overrideIgnored: false,
  ...o,
});

function setup(initial: LlmStatusEvent | null = null) {
  const log = new EventLog(new MemoryEventStore(), { clock: { now: () => 5 } });
  const seen: LlmStatusEvent[] = [];
  log.on('llm.status', (e) => seen.push(e.data));
  // Like app/settings.ts: values are stored as JSON and every get re-parses through the zod schema, so keys
  // come back in schema order, not insertion order.
  const store = new Map<string, string>([
    ['llm.status', JSON.stringify(initial)],
    ['llm.claude-cli', JSON.stringify({ path: '', model: '', effort: '', inheritUserConfig: false, configDir: '' })],
  ]);
  const schemas = AppSettingsSchemas as unknown as Record<string, { parse(v: unknown): unknown }>;
  const settings = {
    get: (k: string) => schemas[k]!.parse(JSON.parse(store.get(k)!)),
    set: (k: string, v: unknown) => void store.set(k, JSON.stringify(schemas[k]!.parse(v))),
    all: () => ({}),
  };
  const calls: string[] = [];
  let next = bs();
  const backend = {
    id: 'claude-cli',
    checkAuth: () => (calls.push('checkAuth'), Promise.resolve(next)),
    test: () => (calls.push('test'), Promise.resolve(next)),
    detect: () => Promise.resolve(next),
    openLogin: () => (calls.push('openLogin'), Promise.resolve()),
  } as unknown as LlmBackend;
  const svc = new LlmStatusService({
    backend: () => backend,
    settings: settings as never,
    events: () => log,
    tx: (fn) => fn(),
    now: () => NOW,
  });
  return { svc, log, seen, store, calls, set: (b: BackendStatus) => void (next = b) };
}

describe('toLlmStatus (03 §2 llm.status)', () => {
  it('maps a signed-in backend', () => {
    const s = toLlmStatus(bs({ auth: 'signed_in', authMethod: 'claude.ai' }), null, NOW);
    expect(LlmStatusSchema.parse(s)).toEqual({
      backend: 'claude-cli', installed: true, version: '2.1.330', compatibility: 'ok', missingFlags: [],
      auth: 'signed_in', authMethod: 'claude.ai', resetAt: null, isDefault: true,
    });
  });
  it('not_installed -> installed:false, no auth', () => {
    const s = toLlmStatus(bs({ status: 'not_installed', version: null, path: null }), null, NOW);
    expect(s).toMatchObject({ installed: false, version: null });
    expect(s.auth).toBeUndefined();
  });
  it('outdated -> installed with compatibility outdated and missingFlags (Q-1-64)', () => {
    const s = toLlmStatus(bs({ status: 'outdated', missingFlags: ['--tools'] }), null, NOW);
    expect(s).toMatchObject({ installed: true, compatibility: 'outdated', missingFlags: ['--tools'] });
  });
  it('keeps the previous auth when a test failed without an auth state', () => {
    const prev = toLlmStatus(bs({ auth: 'signed_in', authMethod: 'claude.ai' }), null, NOW);
    const s = toLlmStatus(bs({}), prev, NOW);
    expect(s).toMatchObject({ auth: 'signed_in', authMethod: 'claude.ai' });
  });
});

describe('LlmStatusService', () => {
  it('refresh runs checkAuth, caches in settings and emits llm.status once per change', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in', authMethod: 'claude.ai' }));
    const r = await t.svc.refresh();
    expect(r.auth).toBe('signed_in');
    expect(t.calls).toEqual(['checkAuth']);
    expect(t.seen).toHaveLength(1);
    expect(LlmStatusSchema.parse(JSON.parse(t.store.get('llm.status')!))).toMatchObject({ auth: 'signed_in' });
    await t.svc.refresh();
    expect(t.seen).toHaveLength(1); // unchanged -> no event
    t.set(bs({ auth: 'signed_out', authMethod: 'none' }));
    await t.svc.refresh();
    expect(t.seen.map((e) => e.auth)).toEqual(['signed_in', 'signed_out']);
  });

  it('noteRunError: a run that saw llm_signed_out flips a signed-in cache to signed_out; other codes do not', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in', authMethod: 'claude.ai' }));
    await t.svc.refresh();
    t.svc.noteRunError({ code: 'llm_failed' });
    expect(t.seen).toHaveLength(1);
    t.svc.noteRunError({ code: 'llm_signed_out' });
    expect(t.seen.map((e) => e.auth)).toEqual(['signed_in', 'signed_out']);
    t.svc.noteRunError({ code: 'llm_signed_out' });
    expect(t.seen).toHaveLength(2); // already signed out -> no repeat event
  });

  it('test runs the ping and emits limited with resetAt', async () => {
    const t = setup();
    t.set(bs({ auth: 'limited', resetAt: 123 }));
    await t.svc.test();
    expect(t.calls).toEqual(['test']);
    expect(t.seen[0]).toMatchObject({ auth: 'limited', resetAt: 123 });
  });

  it('setPath stores llm.claude-cli.path then re-detects', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in' }));
    await t.svc.setPath('/opt/claude');
    expect(JSON.parse(t.store.get('llm.claude-cli')!)).toMatchObject({ path: '/opt/claude', configDir: '' });
    expect(t.calls).toEqual(['checkAuth']);
  });

  it('openLogin delegates to the backend', async () => {
    const t = setup();
    await t.svc.openLogin();
    expect(t.calls).toEqual(['openLogin']);
  });

  it('current() returns the cache', async () => {
    const t = setup();
    expect(t.svc.current()).toBeNull();
    t.set(bs({ auth: 'signed_in' }));
    await t.svc.refresh();
    expect(t.svc.current()?.auth).toBe('signed_in');
  });

  it('an unchanged status through the zod-parsing settings emits no second event (key order, review fix 1)', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in', authMethod: 'claude.ai', loginExpiresAt: '2026-12-05T00:00:00Z' }));
    await t.svc.refresh();
    await t.svc.refresh();
    await t.svc.test();
    expect(t.seen).toHaveLength(1);
  });

  it('a check that errored without an auth state drops the previous signed_in and surfaces the error', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in', authMethod: 'claude.ai' }));
    await t.svc.refresh();
    const err = { code: 'llm_failed', message: 'boom', retryable: true, at: 1 } as const;
    t.set(bs({ error: err }));
    const r = await t.svc.refresh();
    expect(r.error?.code).toBe('llm_failed');
    expect(t.seen.at(-1)?.auth).toBeUndefined();
    expect(t.seen.at(-1)?.authMethod).toBeUndefined();
    expect(t.svc.current()?.auth).toBeUndefined();
  });

  it('caches and emits loginExpiresAt (ms) and loginExpiresSoon (Q-1-80)', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in', loginExpiresAt: '2026-12-05T00:00:00Z' }));
    await t.svc.refresh();
    expect(t.seen[0]).toMatchObject({ loginExpiresAt: Date.parse('2026-12-05T00:00:00Z'), loginExpiresSoon: true });
    t.set(bs({ auth: 'signed_in', loginExpiresAt: Date.parse('2027-01-01T00:00:00Z') }));
    await t.svc.refresh();
    expect(t.seen.at(-1)).toMatchObject({ loginExpiresAt: Date.parse('2027-01-01T00:00:00Z'), loginExpiresSoon: false });
  });

  it('unparseable expiry (fixture "<REDACTED>") adds neither field', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in', loginExpiresAt: '<REDACTED>' }));
    await t.svc.refresh();
    expect(t.seen[0]).not.toHaveProperty('loginExpiresAt');
    expect(t.seen[0]).not.toHaveProperty('loginExpiresSoon');
  });

  it('a test ping that learns no expiry keeps the cached one', async () => {
    const t = setup();
    t.set(bs({ auth: 'signed_in', loginExpiresAt: '2026-12-05T00:00:00Z' }));
    await t.svc.refresh();
    t.set(bs({ auth: 'signed_in' }));
    await t.svc.test();
    expect(t.svc.current()?.loginExpiresAt).toBe(Date.parse('2026-12-05T00:00:00Z'));
  });
});

describe('loginExpiresSoon', () => {
  it('< 10 days (08 §2)', () => {
    const now = Date.parse('2026-12-01T00:00:00Z');
    expect(loginExpiresSoon('2026-12-05T00:00:00Z', now)).toBe(true);
    expect(loginExpiresSoon('2026-12-20T00:00:00Z', now)).toBe(false);
    expect(loginExpiresSoon(now + 86_400_000, now)).toBe(true);
    expect(loginExpiresSoon(null, now)).toBe(false);
    expect(loginExpiresSoon('<REDACTED>', now)).toBe(false);
    expect(loginExpiresSoon(undefined, now)).toBe(false);
  });
});

describe('usage limits (DL-81)', () => {
  const L = { backend: 'claude-cli', observedAt: 5, windows: [{ id: 'session' as const, usedPercent: 1, resetsAt: 9, status: 'allowed' as const }] };
  it('is null before the first reading; noteUsageLimits persists and emits once', () => {
    const t = setup();
    t.store.set('llm.usageLimits', 'null');
    const emitted: unknown[] = [];
    t.log.on('llm.usageLimits', (e) => emitted.push(e.data));
    expect(t.svc.usageLimits()).toBeNull();
    t.svc.noteUsageLimits(L);
    expect(t.svc.usageLimits()).toEqual(L);
    expect(emitted).toEqual([L]);
  });
});
