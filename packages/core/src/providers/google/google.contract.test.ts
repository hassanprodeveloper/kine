// Contract tests for the Gemini client, error mapper, key test and manifests (S5-T19; 05 §1-§2, Key tests; 06 §2.3).
// Fixture is spec-derived, not recorded; no live provider calls. Each UNVERIFIED value is pinned in unverified[].
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ModelManifestSchema } from '@kine/schema';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { checkManifestConsistency, createCatalog } from '../../catalog';
import type { SecretStore } from '../../host/ports';
import type { EngineContext } from '../../modules';
import { discoverAfterSaves, discoverKeyTests } from '../key-tests';
import { createGeminiImageAdapter, GEMINI_FLASH_SLOTS, GEMINI_PRO_SLOTS } from './adapter';
import { createGeminiClient, GOOGLE_BASE_URL } from './client';
import { mapGeminiError, mapGeminiOutcome } from './errors';
import { keyTest } from './key-test';
import { manifest as flash } from './models/gemini-3-1-flash-image';
import { manifest as pro } from './models/gemini-3-pro-image';
import { manifest as nano } from './models/gemini-nano-banana-2-1';

const fx = JSON.parse(
  readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/google/responses.json'), 'utf8'),
) as { modelsOk: unknown; errors: Record<string, { status: number; body: unknown; code: string }> };

const KEY = 'placeholder-key-do-not-leak';
const secrets: SecretStore = { get: async () => KEY };
const json = { headers: { 'content-type': 'application/json' } };

function setup() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  return { pool: agent.get('https://generativelanguage.googleapis.com'), client: createGeminiClient({ secrets, dispatcher: agent }) };
}

describe('gemini key test (05 Key tests)', () => {
  it('sends x-goog-api-key to GET /v1beta/models; 200 is valid', async () => {
    const { pool, client } = setup();
    let hdr: unknown;
    pool.intercept({ path: '/v1beta/models', method: 'GET' }).reply((o) => {
      hdr = (o.headers as Record<string, string>)['x-goog-api-key'];
      return { statusCode: 200, data: JSON.stringify(fx.modelsOk), responseOptions: json };
    });
    expect(GOOGLE_BASE_URL).toBe('https://generativelanguage.googleapis.com/v1beta');
    expect(await client.testKey()).toBe('valid');
    expect(hdr).toBe(KEY);
  });

  it.each([
    ['400_invalid', 'invalid'], // invalid-key status UNVERIFIED: 400 or 403 both mean invalid
    ['403', 'invalid'],
    ['429_quota', 'quota'],
    ['429_rate', 'rate_limited'],
  ])('%s gives %s', async (name, outcome) => {
    const { pool, client } = setup();
    const e = fx.errors[name]!;
    pool.intercept({ path: '/v1beta/models', method: 'GET' }).reply(e.status, e.body as object, json);
    expect(await client.testKey('candidate')).toBe(outcome);
  });

  it('no saved key gives no_key', async () => {
    const agent = new MockAgent();
    agent.disableNetConnect();
    expect(await createGeminiClient({ secrets: { get: async () => null }, dispatcher: agent }).testKey()).toBe('no_key');
  });

  it('is discovered by glob and delegates to the client', async () => {
    expect([...discoverKeyTests().keys()]).toContain('google');
    expect([...discoverAfterSaves().keys()]).toContain('google');
    let candidate: string | undefined;
    const engine = { get: () => ({ testKey: async (k?: string) => ((candidate = k), 'valid'), clearKeyCache: () => undefined }) } as unknown as EngineContext;
    expect(await keyTest(engine, 'abc')).toBe('valid');
    expect(candidate).toBe('abc');
  });
});

describe('gemini error mapping (05 §2 Gemini rows)', () => {
  it.each(Object.entries(fx.errors))('%s maps per the table', (_n, e) => {
    const k = mapGeminiError(e.status, e.body, 'after_send', 0);
    expect(k.code).toBe(e.code);
    expect(k.provider).toBe('google');
  });
  it('rate limit, overload and server errors are retryable; quota and billing are not', () => {
    for (const n of ['429_rate', '429_rate_legacy', '503', '500']) expect(mapGeminiError(fx.errors[n]!.status, fx.errors[n]!.body, 'after_send', 0).retryable).toBe(true);
    for (const n of ['429_quota', '400_billing']) expect(mapGeminiError(fx.errors[n]!.status, fx.errors[n]!.body, 'after_send', 0).retryable).toBe(false);
  });
  it('redacts the key from provider text', () => {
    const k = mapGeminiError(403, { error: { message: `bad ${KEY}` } }, 'after_send', 0, [KEY]);
    expect(JSON.stringify(k)).not.toContain(KEY);
  });
  it('finishReason and blockReason refusals map to content_rejected; NO_IMAGE is a retryable provider_error', () => {
    for (const r of ['SAFETY', 'PROHIBITED_CONTENT', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT', 'IMAGE_RECITATION']) {
      expect(mapGeminiOutcome({ candidates: [{ finishReason: r }] }, 'after_send', 0)?.code).toBe('content_rejected');
    }
    for (const r of ['SAFETY', 'OTHER', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'IMAGE_SAFETY']) {
      expect(mapGeminiOutcome({ promptFeedback: { blockReason: r } }, 'after_send', 0)?.code).toBe('content_rejected');
    }
    for (const r of ['NO_IMAGE', 'IMAGE_OTHER']) expect(mapGeminiOutcome({ candidates: [{ finishReason: r }] }, 'after_send', 0)).toMatchObject({ code: 'provider_error', retryable: true });
    expect(mapGeminiOutcome({ candidates: [{ finishReason: 'STOP' }] }, 'after_send', 0)).toBeNull();
  });
});

describe('gemini manifests (06 §2.3)', () => {
  const all = [pro, flash, nano];
  it.each(all.map((m) => [m.id, m] as const))('%s parses and is self-consistent', (_id, m) => {
    const parsed = ModelManifestSchema.parse(m);
    expect(checkManifestConsistency(parsed)).toEqual([]);
    expect(parsed.provider).toBe('google');
    expect(parsed.modality).toBe('image');
    expect(parsed.endpoint).toMatch(/:generateContent$/);
    expect(parsed.sources.length).toBeGreaterThan(0);
  });
  it('has the three documented ids', () => {
    expect(all.map((m) => m.providerModelId)).toEqual(['gemini-3-pro-image', 'gemini-3.1-flash-image', 'gemini-nano-banana-2.1']);
  });
  it('sizes: 512 only on 3.1 Flash; 14 refs; extreme ratios only on Flash and 2.1', () => {
    expect(pro.capabilities.resolutions).toEqual(['1K', '2K', '4K']);
    expect(flash.capabilities.resolutions).toEqual(['512', '1K', '2K', '4K']);
    expect(nano.capabilities.resolutions).toEqual(['1K', '2K', '4K']);
    for (const m of all) expect(m.capabilities.refs.images).toBe(14);
    expect(pro.capabilities.aspectRatios).not.toContain('1:8');
    expect(flash.capabilities.aspectRatios).toContain('1:8');
    expect(nano.capabilities.aspectRatios).toContain('8:1');
  });
  it('params use the generateContent imageConfig fields; default size 2K', () => {
    for (const m of all) {
      expect(m.params.find((p) => p.key === 'aspectRatio')?.providerField).toBe('generationConfig.imageConfig.aspectRatio');
      expect(m.params.find((p) => p.key === 'imageSize')).toMatchObject({ default: '2K', providerField: 'generationConfig.imageConfig.imageSize' });
    }
  });
  it('thinkingLevel is not offered (field path UNVERIFIED) and is listed in unverified[]', () => {
    for (const m of all) {
      expect(m.params.some((p) => p.key === 'thinkingLevel')).toBe(false);
      expect(m.unverified).toContain('params.thinkingLevel');
    }
  });
  it('every UNVERIFIED value is listed (limits, latency, seed, candidateCount, ref size, thinking)', () => {
    for (const m of all) expect(m.unverified).toEqual(expect.arrayContaining(['limits', 'latency', 'capabilities.seed', 'capabilities.variants', 'capabilities.refs.imageMaxBytes']));
    expect(pro.limits.rpm).toBeNull();
  });
  it('the menu lists the models only when a Google key is saved and valid (H3)', () => {
    const cat = (credentials: Array<{ provider: string; status: string }>) =>
      createCatalog({ './google/models/a.ts': { manifest: pro } }).availability(credentials as never)[0]!.available;
    expect(cat([])).toBe(false);
    expect(cat([{ provider: 'google', status: 'valid' }])).toBe(true);
  });
});

// ---- generateContent adapter (V18-T03); synthetic fixtures per manifest id (Q-9-15) ----
const fxDir = join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/google');
const fxResp = (id: string, name: string): object => (JSON.parse(readFileSync(join(fxDir, id, `${name}.json`), 'utf8')) as { response: { body: object } }).response.body;
const genManifests = [
  ['gemini-3-pro-image', pro, GEMINI_PRO_SLOTS],
  ['gemini-3-1-flash-image', flash, GEMINI_FLASH_SLOTS],
  ['gemini-nano-banana-2-1', nano, GEMINI_FLASH_SLOTS],
] as const;

describe.each(genManifests)('gemini adapter contract: %s', (dir, m, slots) => {
  const path = `/v1beta${m.endpoint}`;
  const run = async (replies: Array<{ status?: number; body: object }>) => {
    const { pool, client } = setup();
    let requests = 0;
    let sent: unknown;
    for (const r of replies)
      pool.intercept({ path, method: 'POST' }).reply((o) => {
        requests++;
        sent = JSON.parse(String(o.body));
        return { statusCode: r.status ?? 200, data: JSON.stringify(r.body), responseOptions: json };
      });
    const a = createGeminiImageAdapter(m, client, { slots });
    const payload = a.buildPayload({ modelId: m.id, modes: [], params: { aspectRatio: '16:9', imageSize: '2K' }, refs: { images: 0, videos: 0, audios: 0 }, prompt: 'A fox' }, []);
    const outcome = await a.submit(payload, { idemKey: 'k', signal: new AbortController().signal }).then(
      (r) => ({ ok: r }),
      (e: { kine?: { code: string } }) => ({ err: e }),
    );
    return { outcome, requests: () => requests, sent: () => sent };
  };

  it('success: inline image and raw usage; request carries the key header path and payload', async () => {
    const r = await run([{ body: fxResp(dir, 'success') }]);
    expect(r.outcome).toMatchObject({ ok: { kind: 'completed', result: { outputs: [{ mime: 'image/png' }], usage: { thoughtsTokenCount: 40, totalTokenCount: 1342 } } } });
    expect(r.sent()).toMatchObject({ generationConfig: { imageConfig: { aspectRatio: '16:9', imageSize: '2K' } } });
  });
  it.each(['image-safety', 'blocked'])('%s -> content_rejected, one request', async (name) => {
    const r = await run([{ body: fxResp(dir, name) }]);
    expect(r.outcome).toMatchObject({ err: { kine: { code: 'content_rejected' } } });
    expect(r.requests()).toBe(1);
  });
  it('NO_IMAGE then success: two requests, completed', async () => {
    const r = await run([{ body: fxResp(dir, 'no-image') }, { body: fxResp(dir, 'success') }]);
    expect(r.outcome).toHaveProperty('ok');
    expect(r.requests()).toBe(2);
  });
  it('NO_IMAGE twice -> provider_error after exactly two requests', async () => {
    const r = await run([{ body: fxResp(dir, 'no-image') }, { body: fxResp(dir, 'no-image') }]);
    expect(r.outcome).toMatchObject({ err: { kine: { code: 'provider_error' } } });
    expect(r.requests()).toBe(2);
  });
  it('429 -> rate_limited; legacy 401 body -> auth_invalid', async () => {
    expect((await run([{ status: 429, body: fx.errors['429_rate']!.body as object }])).outcome).toMatchObject({ err: { kine: { code: 'rate_limited' } } });
    expect((await run([{ status: 401, body: { error: { code: 'authentication', message: 'bad key' } } }])).outcome).toMatchObject({ err: { kine: { code: 'auth_invalid' } } });
    expect((await run([{ status: 429, body: fx.errors['429_rate_legacy']!.body as object }])).outcome).toMatchObject({ err: { kine: { code: 'rate_limited' } } });
  });
});
