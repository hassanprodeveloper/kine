// MockAgent contract tests for the Kling tasks layer (V18-T04). Fixtures are synthetic (test/fixtures/kling/_tasks).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { KineErrorException } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { createAdapterRegistry } from '../adapters';
import { createKlingClient, KLING_BASE_URL } from './client';
import klingModule from './kling.module';
import { createKlingTasks } from './tasks';

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/kling/_tasks');
const fx = (n: string): unknown => JSON.parse(readFileSync(join(dir, `${n}.json`), 'utf8'));
const secrets: SecretStore = { get: async () => 'placeholder-key' };
const json = { headers: { 'content-type': 'application/json' } };

function setup() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get(KLING_BASE_URL);
  const client = createKlingClient({ secrets, dispatcher: agent, now: () => 1_800_000_000_000 });
  return { pool, tasks: createKlingTasks(client, { now: () => 1_800_000_000_000 }) };
}
const reply = (body: unknown, statusCode = 200) => ({ statusCode, data: JSON.stringify(body), responseOptions: json });
const list = (ids: string[]) => ({ code: 0, message: '', request_id: 'r', data: ids.map((id) => ({ id, status: 'processing' })) });

describe('submitTask', () => {
  it('sends options.external_task_id = idem key, keeps other options, returns data.id', async () => {
    const { pool, tasks } = setup();
    let seen: Record<string, unknown> = {};
    pool.intercept({ path: '/text-to-video/kling-3.0', method: 'POST' }).reply((o) => {
      seen = JSON.parse(String(o.body)) as Record<string, unknown>;
      return reply(fx('submit'));
    });
    const r = await tasks.submitTask('/text-to-video/kling-3.0', { prompt: 'p', options: { watermark_info: { enabled: false } } }, { idemKey: 'idem-1' });
    expect(r).toEqual({ providerJobId: 'kt-1' });
    expect(seen['prompt']).toBe('p');
    expect(seen['options']).toEqual({ watermark_info: { enabled: false }, external_task_id: 'idem-1' });
  });
  it.each([
    [401, { code: 1000, message: 'bad key' }, 'auth_invalid'],
    [429, { code: 1303, message: 'parallel task over limit' }, 'rate_limited'],
  ])('maps HTTP %i to %s', async (status, body, code) => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/x', method: 'POST' }).reply(() => reply(body, status));
    const e = await tasks.submitTask('/x', {}, { idemKey: 'k' }).catch((err: unknown) => err);
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine.code).toBe(code);
  });
});

describe('getStatuses', () => {
  it.each([3, 50, 51])('%i ids take the right number of calls', async (n) => {
    const { pool, tasks } = setup();
    const ids = Array.from({ length: n }, (_, i) => `t${i}`);
    let calls = 0;
    pool.intercept({ path: (p) => p.startsWith('/tasks?task_ids='), method: 'GET' }).reply((o) => {
      calls++;
      const q = decodeURIComponent(o.path.split('task_ids=')[1] ?? '').split(',');
      expect(q.length).toBeLessThanOrEqual(50);
      return reply(list(q));
    }).persist();
    const out = await tasks.getStatuses(ids);
    expect(calls).toBe(n === 51 ? 2 : 1);
    expect(out.size).toBe(n);
  });
  it.each([
    ['submitted', 'queued'],
    ['processing', 'running'],
    ['mystery', 'running'],
  ])('maps %s to %s and keeps raw', async (raw, state) => {
    const { pool, tasks } = setup();
    pool.intercept({ path: (p) => p.startsWith('/tasks?'), method: 'GET' }).reply(() => reply({ code: 0, data: [{ id: 'a', status: raw }] }));
    expect((await tasks.getStatuses(['a'])).get('a')).toEqual({ state, raw });
  });
  it('maps succeeded with outputs, and extractResult returns them', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: (p) => p.startsWith('/tasks?'), method: 'GET' }).reply(() => reply(fx('succeeded')));
    const s = (await tasks.getStatuses(['kt-1'])).get('kt-1')!;
    expect(s.state).toBe('succeeded');
    expect(tasks.extractResult(s).outputs).toEqual([{ url: 'https://cdn.example.test/kt-1.mp4', mime: 'video/mp4' }]);
  });
  it('maps failed with a mapped error', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: (p) => p.startsWith('/tasks?'), method: 'GET' }).reply(() => reply(fx('failed')));
    const s = (await tasks.getStatuses(['kt-2'])).get('kt-2')!;
    expect(s.state).toBe('failed');
    expect(s.error?.code).toBe('provider_error');
    expect(s.error?.message).toBe('generation failed');
  });
  it('maps 1303 on a status call to rate_limited', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: (p) => p.startsWith('/tasks?'), method: 'GET' }).reply(() => reply({ code: 1303, message: 'x' }, 429));
    const e = (await tasks.getStatuses(['a']).catch((err: unknown) => err)) as KineErrorException;
    expect(e.kine.code).toBe('rate_limited');
  });
});

describe('findByExternalId', () => {
  it('finds a task by external id', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/tasks?external_task_ids=idem-1', method: 'GET' }).reply(() => reply(fx('succeeded')));
    expect((await tasks.findByExternalId('idem-1'))?.id).toBe('kt-1');
  });
  it('returns undefined on an empty list', async () => {
    const { pool, tasks } = setup();
    pool.intercept({ path: '/tasks?external_task_ids=nope', method: 'GET' }).reply(() => reply(fx('empty')));
    expect(await tasks.findByExternalId('nope')).toBeUndefined();
  });
});

describe('kling module', () => {
  it('registers poll settings {qps: 2, idsPerCall: 50}', () => {
    const reg = createAdapterRegistry(() => ({ get: () => undefined, models: () => [], availability: () => [] }) as never);
    const services = { adapters: reg, secretStore: secrets } as Record<string, unknown>;
    klingModule.init({ boot: { testMode: false }, get: (k: string) => services[k], provide: (k: string, v: unknown) => void (services[k] = v) } as never);
    expect(reg.pollSettings('kling')).toEqual({ qps: 2, idsPerCall: 50 });
  });
});
