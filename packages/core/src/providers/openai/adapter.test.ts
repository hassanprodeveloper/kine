// GPT Image adapter: request goldens, OA-3, contract scenarios (MockAgent, synthetic fixtures; 14 §4, Q-9-15).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelManifest } from '@kine/schema';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { KineErrorException } from '../../errors';
import { metaOf } from '../http';
import type { ModelAdapter, ResolvedRef } from '../types';
import { checkCustomSize, createGptImageAdapter } from './adapter';
import { createOpenAiClient, OPENAI_BASE_URL } from './client';
import { manifest as f25 } from './models/gpt-image-2-5-flare';
import { manifest as s25 } from './models/gpt-image-2-5-sunburst';
import { manifest as f26 } from './models/gpt-image-2-6-flare';
import { manifest as s26 } from './models/gpt-image-2-6-sunburst';

const all: ModelManifest[] = [s26, f26, s25, f25];
const dir = fileURLToPath(new URL('../../../test/fixtures/openai/', import.meta.url));
const fx = (id: string, name: string) => JSON.parse(readFileSync(join(dir, id, `${name}.json`), 'utf8')) as { response: { status: number; headers?: Record<string, string>; body: object }; expectCode?: string };
const json = { headers: { 'content-type': 'application/json' } };
const defaults = (m: ModelManifest) => Object.fromEntries(m.params.map((p) => [p.key, p.default]));
const ref = (n: number): ResolvedRef => ({ kind: 'image', token: `Image ${n}`, url: `data:image/png;base64,AAA${n}` });

function rig(m: ModelManifest) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const client = createOpenAiClient({ secrets: { get: async () => 'placeholder-key' }, dispatcher: agent });
  return { pool: agent.get(OPENAI_BASE_URL.replace('/v1', '')), adapter: createGptImageAdapter(m, client, { now: () => 5 }) };
}
const req = (m: ModelManifest, params: Record<string, unknown> = {}, images = 0) => ({ modelId: m.id, modes: [], params: { ...defaults(m), ...params }, refs: { images, videos: 0, audios: 0 }, prompt: 'A fox on a roof' });

describe.each(all.map((m) => [m.id, m] as const))('%s request goldens', (_id, m) => {
  const { adapter } = rig(m);
  const expectBase = (p: Record<string, unknown>) => {
    expect(p).toMatchObject({ model: m.providerModelId, prompt: 'A fox on a roof', n: 1 });
    expect(p).not.toHaveProperty('seed');
  };
  it('text only: generations payload', () => {
    const p = adapter.buildPayload(req(m), []);
    expectBase(p);
    expect(p).toEqual({ model: m.providerModelId, prompt: 'A fox on a roof', size: 'auto', quality: 'auto', background: 'opaque', output_format: 'png', moderation: 'auto', n: 1 });
  });
  it('3 refs: images[3] data URLs in ref order', () => {
    const p = adapter.buildPayload(req(m, {}, 3), [ref(1), ref(2), ref(3)]);
    expectBase(p);
    expect(p['images']).toEqual([{ image_url: 'data:image/png;base64,AAA1' }, { image_url: 'data:image/png;base64,AAA2' }, { image_url: 'data:image/png;base64,AAA3' }]);
  });
  it('custom 2560x1440', () => {
    const p = adapter.buildPayload(req(m, { size: '2560x1440' }), []);
    expectBase(p);
    expect(p['size']).toBe('2560x1440');
  });
  it('a seed param is never sent', () => {
    expect(adapter.buildPayload(req(m, { seed: 7 }), [])).not.toHaveProperty('seed');
  });
});

describe('OA-3 custom size', () => {
  const sev = (s: string) => checkCustomSize(s26, s)?.severity;
  it('2560x1440 passes', () => expect(sev('2560x1440')).toBeUndefined());
  it('2550x1440 blocks (not a multiple of 16)', () => expect(sev('2550x1440')).toBe('block'));
  it('4000x1000 blocks', () => expect(sev('4000x1000')).toBe('block'));
  it('3840x2160 warns (experimental)', () => expect(sev('3840x2160')).toBe('warn'));
  it('ratio and area limits block', () => {
    expect(sev('3200x992')).toBe('block'); // ratio > 3
    expect(sev('512x1008')).toBe('block'); // area < 655,360
  });
  it.each(all.map((m) => [m.id, m] as const))('%s: validate carries the issue; buildPayload throws on a block', (_i, m) => {
    const { adapter } = rig(m);
    expect(adapter.validate(req(m, { size: '3840x2160' })).find((i) => i.ruleId === 'OA-3')?.severity).toBe('warn');
    expect(() => adapter.buildPayload(req(m, { size: '2550x1440' }), [])).toThrow(KineErrorException);
  });
  it('more than 16 refs blocks (OA-1)', () => {
    const { adapter } = rig(s26);
    expect(adapter.validate(req(s26, {}, 17)).some((i) => i.ruleId === 'OA-1' && i.severity === 'block')).toBe(true);
  });
});

describe.each(all.map((m) => [m.id, m] as const))('%s contract scenarios', (id, m) => {
  const abort = new AbortController().signal;
  const call = async (r: ReturnType<typeof rig>, images = 0) => r.adapter.submit(r.adapter.buildPayload(req(m, {}, images), images ? [ref(1)] : []), { idemKey: 'k', signal: abort });

  it('success: b64 + raw numeric usage; sync mode, nothing to poll', async () => {
    const r = rig(m);
    let body: unknown;
    let auth: unknown;
    r.pool.intercept({ path: '/v1/images/generations', method: 'POST' }).reply((o) => ((body = JSON.parse(String(o.body))), (auth = (o.headers as Record<string, string>)['authorization']), { statusCode: 200, data: JSON.stringify(fx(id, 'submit-ok-b64').response.body), responseOptions: json }));
    const res = await call(r);
    expect(r.adapter.mode).toBe('sync');
    expect(res.kind).toBe('completed');
    expect(res.result.outputs).toEqual([{ b64: expect.stringMatching(/^iVBOR/), mime: 'image/png' }]);
    expect(res.result.usage).toEqual({ input_tokens: 40, output_tokens: 1056, total_tokens: 1096 });
    expect(body).toMatchObject({ model: m.providerModelId, n: 1 });
    expect(auth).toBe('Bearer placeholder-key');
    expect([...(await r.adapter.getStatus())]).toEqual([]);
    expect((r.adapter as ModelAdapter).listForReconcile).toBeUndefined();
    expect((r.adapter as ModelAdapter).cancel).toBeUndefined();
  });

  it('refs go to /images/edits as JSON images[]', async () => {
    const r = rig(m);
    let body: { images?: unknown } = {};
    r.pool.intercept({ path: '/v1/images/edits', method: 'POST' }).reply((o) => ((body = JSON.parse(String(o.body))), { statusCode: 200, data: JSON.stringify(fx(id, 'submit-ok-b64').response.body), responseOptions: json }));
    await call(r, 1);
    expect(body.images).toEqual([{ image_url: 'data:image/png;base64,AAA1' }]);
  });

  it.each([
    ['moderation', 'content_rejected'],
    ['org-not-verified', 'permission_denied'],
    ['quota', 'quota_exhausted'],
    ['rate-limited', 'rate_limited'],
  ])('%s -> %s', async (name, code) => {
    const r = rig(m);
    const f = fx(id, name);
    r.pool.intercept({ path: '/v1/images/generations', method: 'POST' }).reply(f.response.status, f.response.body, { headers: { 'content-type': 'application/json', ...(f.response.headers ?? {}) } });
    const e = await call(r).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine.code).toBe(code);
    expect(metaOf(e)?.phase).toBe('after_send');
    if (name === 'rate-limited') expect(metaOf(e)?.retryAfterMs).toBe(7000);
  });

  it('api_key_spend_limit_exceeded is a quota error too', async () => {
    const r = rig(m);
    r.pool.intercept({ path: '/v1/images/generations', method: 'POST' }).reply(429, { error: { message: 'limit', type: 'insufficient_quota', code: 'api_key_spend_limit_exceeded' } }, json);
    expect(((await call(r).catch((x: unknown) => x)) as KineErrorException).kine.code).toBe('quota_exhausted');
  });

  it('a timeout after send is left to the submitter (no image, no retry)', async () => {
    const r = rig(m);
    r.pool.intercept({ path: '/v1/images/generations', method: 'POST' }).replyWithError(Object.assign(new Error('headers timeout'), { code: 'UND_ERR_HEADERS_TIMEOUT' }));
    const e = await call(r).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(KineErrorException);
    expect(metaOf(e)?.phase).toBe('after_send');
  });

  it('a 200 without an image is submit_unconfirmed', async () => {
    const r = rig(m);
    r.pool.intercept({ path: '/v1/images/generations', method: 'POST' }).reply(200, { data: [] }, json);
    expect(((await call(r).catch((x: unknown) => x)) as KineErrorException).kine.code).toBe('submit_unconfirmed');
  });
});
