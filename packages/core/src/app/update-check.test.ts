import { MockAgent } from 'undici';
import { afterEach, describe, expect, it } from 'vitest';
import type { AppUpdateAvailableEvent } from '@kine/schema';
import type { Timers } from '../host/ports';
import { startUpdateCheck, UPDATE_CHECK_INTERVAL_MS, type UpdateCheckSettings } from './update-check';

const rel = (tag: string, o: Partial<{ prerelease: boolean; draft: boolean }> = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/o/r/releases/tag/${tag}`,
  prerelease: o.prerelease ?? false,
  draft: o.draft ?? false,
  published_at: o.draft ? null : '2026-12-01T00:00:00Z',
});

function fakeTimers() {
  let now = 0;
  const q: { at: number; cb: () => void; id: number }[] = [];
  let n = 0;
  const timers: Timers = {
    setTimeout(cb, ms) {
      const id = ++n;
      q.push({ at: now + ms, cb, id });
      return id;
    },
    clearTimeout(h) {
      const i = q.findIndex((t) => t.id === h);
      if (i >= 0) q.splice(i, 1);
    },
  };
  const advance = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      q.sort((a, b) => a.at - b.at);
      const next = q[0];
      if (next === undefined || next.at > end) break;
      q.shift();
      now = next.at;
      next.cb();
      for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
    }
    now = end;
  };
  return { timers, advance, clock: { now: () => now } };
}

const agents: MockAgent[] = [];
afterEach(() => agents.splice(0).forEach((a) => void a.close()));

function setup(opts: { settings?: Partial<UpdateCheckSettings>; repo?: string | null; appVersion?: string } = {}) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  agents.push(agent);
  const pool = agent.get('https://api.github.com');
  const t = fakeTimers();
  const events: AppUpdateAvailableEvent[] = [];
  const seen: { headers: unknown; body: unknown; method: unknown }[] = [];
  const settings: UpdateCheckSettings = { 'updates.check': true, 'updates.channel': 'latest', ...opts.settings };
  const reply = (status: number, body: unknown, times = 1) =>
    pool
      .intercept({ path: '/repos/o/r/releases', method: 'GET' })
      .reply(status, (req) => {
        seen.push({ headers: req.headers, body: req.body, method: req.method });
        return body as object;
      })
      .times(times);
  const chk = startUpdateCheck({
    appVersion: opts.appVersion ?? '1.0.0',
    repo: opts.repo === undefined ? 'o/r' : opts.repo,
    getSettings: () => settings,
    clock: t.clock,
    timers: t.timers,
    http: agent,
    onUpdate: (e) => events.push(e),
  });
  return { t, events, seen, reply, chk, settings };
}

describe('startUpdateCheck', () => {
  it('reports a newer stable once, not again for the same version', async () => {
    const s = setup();
    s.reply(200, [rel('v1.1.0'), rel('v0.9.0')], 2);
    await s.t.advance(0);
    expect(s.events).toEqual([{ version: '1.1.0', url: 'https://github.com/o/r/releases/tag/v1.1.0', prerelease: false, publishedAt: '2026-12-01T00:00:00Z' }]);
    await s.t.advance(UPDATE_CHECK_INTERVAL_MS);
    expect(s.events).toHaveLength(1);
    s.chk.stop();
  });
  it('says nothing for the same or an older release', async () => {
    const s = setup();
    s.reply(200, [rel('v1.0.0'), rel('v0.9.0')]);
    await s.t.advance(0);
    expect(s.events).toEqual([]);
  });
  it('offers a newer prerelease only on beta', async () => {
    const a = setup();
    a.reply(200, [rel('v1.2.0-beta.1', { prerelease: true })]);
    await a.t.advance(0);
    expect(a.events).toEqual([]);
    const b = setup({ settings: { 'updates.channel': 'beta' } });
    b.reply(200, [rel('v1.2.0-beta.1', { prerelease: true }), rel('v1.1.0')]);
    await b.t.advance(0);
    expect(b.events.map((e) => [e.version, e.prerelease])).toEqual([['1.2.0-beta.1', true]]);
  });
  it('ignores drafts', async () => {
    const s = setup({ settings: { 'updates.channel': 'beta' } });
    s.reply(200, [rel('v2.0.0', { draft: true })]);
    await s.t.advance(0);
    expect(s.events).toEqual([]);
  });
  it('sends no request when updates.check is off or there is no repo', async () => {
    const a = setup({ settings: { 'updates.check': false } });
    await a.t.advance(0);
    await a.chk.checkNow();
    expect(a.seen).toHaveLength(0);
    const b = setup({ repo: null });
    await b.t.advance(0);
    await b.chk.checkNow();
    expect(b.seen).toHaveLength(0);
  });
  it.each([403, 429, 500])('stays silent on %i and retries next tick', async (status) => {
    const s = setup();
    s.reply(status, { message: 'limit' });
    await s.t.advance(0);
    expect(s.events).toEqual([]);
    s.reply(200, [rel('v1.1.0')]);
    await s.t.advance(UPDATE_CHECK_INTERVAL_MS);
    expect(s.events).toHaveLength(1);
  });
  it('stays silent on a network error and retries next tick', async () => {
    const s = setup();
    // no interceptor: MockAgent rejects the request
    await s.t.advance(0);
    expect(s.events).toEqual([]);
    s.reply(200, [rel('v1.1.0')]);
    await s.t.advance(UPDATE_CHECK_INTERVAL_MS);
    expect(s.events).toHaveLength(1);
  });
  it('checks at start and after 6 h, with no body and no auth header', async () => {
    const s = setup();
    s.reply(200, [], 2);
    await s.t.advance(0);
    expect(s.seen).toHaveLength(1);
    await s.t.advance(UPDATE_CHECK_INTERVAL_MS - 1);
    expect(s.seen).toHaveLength(1);
    await s.t.advance(1);
    expect(s.seen).toHaveLength(2);
    for (const r of s.seen) {
      const h = JSON.stringify(r.headers).toLowerCase();
      expect(h).not.toContain('authorization');
      expect(h).toContain('user-agent');
      expect(r.method).toBe('GET');
      expect(r.body ?? null).toBeNull();
    }
  });
  it('does not block start: nothing runs before the first timer', () => {
    const s = setup();
    expect(s.seen).toHaveLength(0);
  });
});
