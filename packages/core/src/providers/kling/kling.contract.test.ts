// Contract tests for the Kling client, error mapper, key test and manifests (S5-T17; 05 §1-§2, Key tests; 06 §1 rows 17-22, §3.2).
// Fixture is spec-derived, not recorded; no live provider calls.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ModelManifestSchema } from '@kine/schema';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { checkManifestConsistency } from '../../catalog';
import type { SecretStore } from '../../host/ports';
import type { EngineContext } from '../../modules';
import { discoverAfterSaves, discoverKeyTests } from '../key-tests';
import type { GenerationRequest } from '../types';
import { createKlingAdapter } from './adapter';
import { createKlingClient, KLING_BASE_URL } from './client';
import { createKlingTasks } from './tasks';
import { createElement, elementName, registerElement } from './elements';
import { mapKlingError } from './errors';
import { keyTest } from './key-test';
import { manifest as k40 } from './models/kling-4-0';
import { manifest as k40f } from './models/kling-4-0-flash';
import { manifest as k30 } from './models/kling-3-0';
import { manifest as k30o } from './models/kling-3-0-omni';
import { manifest as k30t } from './models/kling-3-0-turbo';
import { manifest as o1 } from './models/kling-o1';

const fx = JSON.parse(
  readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/kling/responses.json'), 'utf8'),
) as {
  costsOk: unknown;
  errors: Record<string, { status: number; code: string }>;
  tasks: unknown;
};

const KEY = 'placeholder-key-do-not-leak';
const secrets: SecretStore = { get: async () => KEY };
const NOW = 1_800_000_000_000;

function setup() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get(KLING_BASE_URL);
  const client = createKlingClient({ secrets, dispatcher: agent, now: () => NOW });
  return { pool, client };
}
const json = { headers: { 'content-type': 'application/json' } };

describe('kling key test (05 Key tests)', () => {
  it('sends Bearer to GET /account/costs with a 1-day window; 200 + code 0 is valid', async () => {
    const { pool, client } = setup();
    let seen: { auth?: unknown; path?: string } = {};
    pool
      .intercept({ path: (p) => p.startsWith('/account/costs'), method: 'GET' })
      .reply((o) => {
        seen = { auth: (o.headers as Record<string, string>)['authorization'], path: o.path };
        return { statusCode: 200, data: JSON.stringify(fx.costsOk), responseOptions: json };
      });
    expect(await client.testKey()).toBe('valid');
    expect(seen.auth).toBe(`Bearer ${KEY}`);
    expect(seen.path).toBe(`/account/costs?start_time=${NOW - 86_400_000}&end_time=${NOW}`);
  });

  it.each([
    ['1000', 'invalid'],
    ['1101', 'quota'],
    ['1305', 'forbidden'],
    ['1302', 'rate_limited'],
  ])('error code %s gives %s', async (code, outcome) => {
    const { pool, client } = setup();
    const e = fx.errors[code]!;
    pool
      .intercept({ path: (p) => p.startsWith('/account/costs'), method: 'GET' })
      .reply(e.status, { code: Number(code), message: 'x', request_id: 'r' }, json);
    expect(await client.testKey('candidate')).toBe(outcome);
  });

  it('a 200 with a non-zero code is an error, not valid', async () => {
    const { pool, client } = setup();
    pool.intercept({ path: (p) => p.startsWith('/account/costs'), method: 'GET' }).reply(200, { code: 1000, message: 'bad' }, json);
    expect(await client.testKey('k')).toBe('invalid');
  });

  it('no saved key gives no_key', async () => {
    const agent = new MockAgent();
    agent.disableNetConnect();
    const client = createKlingClient({ secrets: { get: async () => null }, dispatcher: agent });
    expect(await client.testKey()).toBe('no_key');
  });

  it('is discovered by glob and its hook clears the cached key', () => {
    expect([...discoverKeyTests().keys()]).toEqual(expect.arrayContaining(['byteplus', 'kling']));
    expect([...discoverAfterSaves().keys()]).toEqual(expect.arrayContaining(['byteplus', 'kling']));
    let candidate: string | undefined;
    const engine = { get: () => ({ testKey: async (k?: string) => ((candidate = k), 'valid'), clearKeyCache: () => undefined }) } as unknown as EngineContext;
    return keyTest(engine, 'abc').then((r) => {
      expect(r).toBe('valid');
      expect(candidate).toBe('abc');
    });
  });
});

describe('kling error mapping (05 §2 Kling rows)', () => {
  it.each(Object.entries(fx.errors))('code %s maps per the table', (code, e) => {
    const k = mapKlingError(e.status, { code: Number(code), message: 'm' }, 'after_send', 0);
    expect(k.code).toBe(e.code);
    expect(k.provider).toBe('kling');
    expect(k.providerCode).toBe(code);
  });
  it('redacts the key from provider text', () => {
    const k = mapKlingError(401, { code: 1000, message: `bad ${KEY}` }, 'after_send', 0, [KEY]);
    expect(JSON.stringify(k)).not.toContain(KEY);
  });
  it('1303 is retryable', () => {
    expect(mapKlingError(429, { code: 1303 }, 'after_send', 0).retryable).toBe(true);
  });
});

describe('kling client tasks', () => {
  it('batch status uses GET /tasks?task_ids=a,b', async () => {
    const { pool, client } = setup();
    pool.intercept({ path: '/tasks?task_ids=t1,t2', method: 'GET' }).reply(200, fx.tasks as object, json);
    const r = await client.getTasks(['t1', 't2']);
    expect((r.json as { data: unknown[] }).data).toHaveLength(1);
  });
});

describe('kling manifests (06 §1 rows 17-22, §3.2)', () => {
  const all = [k40, k40f, k30, k30o, k30t, o1];
  it.each(all.map((m) => [m.id, m] as const))('%s parses and is self-consistent', (_id, m) => {
    const parsed = ModelManifestSchema.parse(m);
    expect(checkManifestConsistency(parsed)).toEqual([]);
    expect(parsed.provider).toBe('kling');
    expect(parsed.sources.length).toBeGreaterThan(0);
  });
  it('has the documented ranges', () => {
    const d = (m: (typeof all)[number]) => [m.capabilities.durations?.min, m.capabilities.durations?.max, m.capabilities.resolutions];
    expect(d(k40)).toEqual([3, 30, ['720p', '1080p', '4k']]);
    expect(d(k40f)).toEqual([3, 20, ['720p']]);
    expect(d(k30)).toEqual([3, 15, ['720p', '1080p', '4k']]);
    expect(d(k30o)).toEqual([3, 15, ['720p', '1080p', '4k']]);
    expect(d(k30t)).toEqual([3, 15, ['720p', '1080p']]);
    expect(d(o1)).toEqual([3, 10, ['720p', '1080p']]);
  });
  it('endpoints follow the new API path names (no mode, no model body field)', () => {
    expect(k30o.endpoint).toBe('/omni-video/kling-3.0-omni');
    expect(o1.endpoint).toBe('/omni-video/kling-o1');
    expect(k40.endpoint).toBe('/text-to-video/kling-4.0');
    expect(all.every((m) => m.capabilities.frames.lastOnly === false)).toBe(true); // KL-1
  });
  it('prompt limits (KL-4) and no seed', () => {
    expect(k30o.capabilities.prompt).toMatchObject({ maxChars: 3072, recommendedChars: 2500 });
    expect(o1.capabilities.prompt.maxChars).toBe(2500);
    expect(k40.capabilities.prompt.maxChars).toBe(26000);
    expect(all.every((m) => !m.capabilities.seed.supported)).toBe(true);
  });
  it('every UNVERIFIED value is listed in unverified[] (DL-32)', () => {
    expect(k40.unverified).toEqual(expect.arrayContaining(['params.resolution', 'params.aspect_ratio', 'params.duration', 'params.audio']));
    expect(k40f.unverified).toEqual(expect.arrayContaining(['capabilities.nativeAudio', 'capabilities.refs.elements']));
    expect(k30.unverified).toEqual(expect.arrayContaining(['params.resolution', 'params.aspect_ratio', 'params.duration']));
    expect(k30t.unverified).toEqual(expect.arrayContaining(['capabilities.nativeAudio', 'capabilities.identity', 'capabilities.refs.elements']));
    for (const m of all) expect(m.unverified).toEqual(expect.arrayContaining(['latency', 'limits.concurrencyDefault']));
  });
  it('turbo and flash allow a first frame only (KL-5)', () => {
    for (const m of [k30t, k40f]) {
      expect(m.capabilities.frames).toEqual({ first: true, last: false, lastOnly: false });
      expect(m.rules.map((r) => r.id)).toContain('KL-5');
    }
  });
  it('the watermark is fixed off and external_task_id is hidden', () => {
    const p = (k: string) => k30o.params.find((x) => x.key === k)!;
    expect(p('watermark')).toMatchObject({ fixed: true, default: false, providerField: 'options.watermark_info.enabled' });
    expect(p('external_task_id')).toMatchObject({ hidden: true, providerField: 'options.external_task_id' });
  });
});

describe('kling elements (05 §8; response shape UNVERIFIED, A-V14-T03-2)', () => {
  it('shortens a long element_name deterministically to 20 characters', () => {
    expect(elementName('  The   Detective of Harbour Street ')).toBe('The Detective of Har');
    expect(elementName('The Detective of Harbour Street')).toBe(elementName('The Detective of Harbour Street'));
    expect(elementName('x'.repeat(30))).toHaveLength(20);
  });

  it('sends frontal_image and 1-3 refer_images, polls to succeed and returns the element id', async () => {
    const { pool, client } = setup();
    let body: Record<string, unknown> = {};
    pool.intercept({ path: '/v1/general/advanced-custom-elements', method: 'POST' }).reply((o) => {
      body = JSON.parse(String(o.body)) as Record<string, unknown>;
      return { statusCode: 200, data: JSON.stringify({ code: 0, data: { task_id: 'E1' } }), responseOptions: json };
    });
    const get = (data: object) => ({ statusCode: 200, data: JSON.stringify({ code: 0, data }), responseOptions: json });
    pool.intercept({ path: '/v1/general/advanced-custom-elements/E1', method: 'GET' }).reply(() => get({ task_status: 'processing' }));
    pool
      .intercept({ path: '/v1/general/advanced-custom-elements/E1', method: 'GET' })
      .reply(() => get({ task_status: 'succeed', task_result: { elements: [{ element_id: 'EL-9' }] } }));
    const r = await registerElement(client, {
      name: 'A very long character name indeed',
      images: { frontal: 'HEAD', refer: ['FRONT', 'BACK'] },
      sleep: async () => undefined,
    });
    expect(r).toEqual({ taskId: 'E1', status: 'active', elementId: 'EL-9' });
    expect(body).toMatchObject({ reference_type: 'image_refer', frontal_image: 'HEAD', element_name: 'A very long characte' });
    expect((body['refer_images'] as unknown[]).length).toBe(2);
  });

  it('refuses 0 or more than 3 refer images before any request', async () => {
    const { client } = setup();
    await expect(createElement(client, { name: 'a', images: { frontal: 'h', refer: [] } })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(createElement(client, { name: 'a', images: { frontal: 'h', refer: ['1', '2', '3', '4'] } })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });
});

describe('kling adapter scenarios (V18-T05; synthetic, task shape UNVERIFIED A-V18-T04-1)', () => {
  const rigAdapter = () => {
    const { pool, client } = setup();
    return { pool, adapter: createKlingAdapter(k30, createKlingTasks(client, { now: () => NOW }), () => NOW) };
  };
  const task = (status: string, extra: object = {}) => ({ code: 0, message: '', request_id: 'r', data: [{ id: 'kt-1', status, ...extra }] });
  const sig = new AbortController().signal;

  it('submit ok answers the task id; the key is sent as Bearer', async () => {
    const { pool, adapter } = rigAdapter();
    let auth: unknown;
    pool.intercept({ path: '/text-to-video/kling-3.0', method: 'POST' }).reply((o) => {
      auth = (o.headers as Record<string, string>)['authorization'];
      return { statusCode: 200, data: JSON.stringify({ code: 0, data: { id: 'kt-1', status: 'submitted' } }), responseOptions: json };
    });
    const p = adapter.buildPayload({ modelId: k30.id, modes: [], params: { resolution: '720p', aspect_ratio: '16:9', duration: 5, audio: 'off' }, refs: { images: 0, videos: 0, audios: 0 }, prompt: 'p' } as GenerationRequest, []);
    expect(await adapter.submit(p, { idemKey: 'i', signal: sig })).toEqual({ kind: 'accepted', providerJobId: 'kt-1' });
    expect(auth).toBe(`Bearer ${KEY}`);
  });

  it('queued → running → succeeded, and the success carries the video url', async () => {
    const { pool, adapter } = rigAdapter();
    const q = { path: '/tasks?task_ids=kt-1', method: 'GET' as const };
    pool.intercept(q).reply(200, task('submitted'), json);
    pool.intercept(q).reply(200, task('processing'), json);
    pool.intercept(q).reply(200, task('succeeded', { outputs: [{ type: 'video', url: 'https://cdn.example.test/v.mp4' }] }), json);
    const states: string[] = [];
    let last!: Awaited<ReturnType<typeof adapter.getStatus>>;
    for (let i = 0; i < 3; i++) {
      last = await adapter.getStatus(['kt-1']);
      states.push(last.get('kt-1')!.state);
    }
    expect(states).toEqual(['queued', 'running', 'succeeded']);
    expect(adapter.extractResult(last.get('kt-1')!).outputs).toEqual([{ url: 'https://cdn.example.test/v.mp4', mime: 'video/mp4' }]);
  });

  it('1303 on submit is rate_limited and retryable', async () => {
    const { pool, adapter } = rigAdapter();
    pool.intercept({ path: '/text-to-video/kling-3.0', method: 'POST' }).reply(429, { code: 1303, message: 'parallel task over resource pack limit', request_id: 'r' }, json);
    const p = { path: '/text-to-video/kling-3.0', body: { prompt: 'p' } };
    const e = (await adapter.submit(p, { idemKey: 'i', signal: sig }).catch((x: unknown) => x)) as { kine: { code: string; retryable?: boolean } };
    expect(e.kine.code).toBe('rate_limited');
    expect(e.kine.retryable).toBe(true);
  });
});
