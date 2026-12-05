// Contract tests for the OpenAI client, error mapper, key test and manifests (S5-T18; 05 §1-§2, Key tests; 06 §2.1).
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
import { createOpenAiClient, OPENAI_BASE_URL } from './client';
import { mapOpenAiError } from './errors';
import { keyTest } from './key-test';
import { manifest as f25 } from './models/gpt-image-2-5-flare';
import { manifest as s25 } from './models/gpt-image-2-5-sunburst';
import { manifest as f26 } from './models/gpt-image-2-6-flare';
import { manifest as s26 } from './models/gpt-image-2-6-sunburst';

const fx = JSON.parse(
  readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/openai/responses.json'), 'utf8'),
) as { modelsOk: unknown; errors: Record<string, { status: number; body: unknown; code: string }> };

const KEY = 'placeholder-key-do-not-leak';
const secrets: SecretStore = { get: async () => KEY };
const json = { headers: { 'content-type': 'application/json' } };

function setup() {
  const agent = new MockAgent();
  agent.disableNetConnect();
  return { pool: agent.get(OPENAI_BASE_URL.replace('/v1', '')), client: createOpenAiClient({ secrets, dispatcher: agent }) };
}

describe('openai key test (05 Key tests)', () => {
  it('sends Bearer to GET /v1/models; 200 is valid', async () => {
    const { pool, client } = setup();
    let auth: unknown;
    pool.intercept({ path: '/v1/models', method: 'GET' }).reply((o) => {
      auth = (o.headers as Record<string, string>)['authorization'];
      return { statusCode: 200, data: JSON.stringify(fx.modelsOk), responseOptions: json };
    });
    expect(await client.testKey()).toBe('valid');
    expect(auth).toBe(`Bearer ${KEY}`);
  });

  it.each([
    ['401', 'invalid'],
    ['403_region', 'forbidden'],
    ['429_quota', 'quota'],
    ['429_rate', 'rate_limited'],
  ])('%s gives %s', async (name, outcome) => {
    const { pool, client } = setup();
    const e = fx.errors[name]!;
    pool.intercept({ path: '/v1/models', method: 'GET' }).reply(e.status, e.body as object, json);
    expect(await client.testKey('candidate')).toBe(outcome);
  });

  it('no saved key gives no_key', async () => {
    const agent = new MockAgent();
    agent.disableNetConnect();
    expect(await createOpenAiClient({ secrets: { get: async () => null }, dispatcher: agent }).testKey()).toBe('no_key');
  });

  it('is discovered by glob and delegates to the client', async () => {
    expect([...discoverKeyTests().keys()]).toContain('openai');
    expect([...discoverAfterSaves().keys()]).toContain('openai');
    let candidate: string | undefined;
    const engine = { get: () => ({ testKey: async (k?: string) => ((candidate = k), 'valid'), clearKeyCache: () => undefined }) } as unknown as EngineContext;
    expect(await keyTest(engine, 'abc')).toBe('valid');
    expect(candidate).toBe('abc');
  });
});

describe('openai error mapping (05 §2 OpenAI rows)', () => {
  it.each(Object.entries(fx.errors))('%s maps per the table', (_n, e) => {
    const k = mapOpenAiError(e.status, e.body, 'after_send', 0);
    expect(k.code).toBe(e.code);
    expect(k.provider).toBe('openai');
  });
  it('moderation_blocked maps on any status (HTTP status UNVERIFIED) and is not retryable', () => {
    const e = fx.errors['moderation_400']!;
    for (const status of [400, 403, 422]) expect(mapOpenAiError(status, e.body, 'after_send', 0).code).toBe('content_rejected');
    expect(mapOpenAiError(400, e.body, 'after_send', 0).retryable).toBe(false);
  });
  it('an unverified organization says to verify it', () => {
    expect(mapOpenAiError(403, fx.errors['403_org']!.body, 'after_send', 0).message).toMatch(/verified/);
  });
  it('rate limit, overload and server errors are retryable; quota is not', () => {
    expect(mapOpenAiError(429, fx.errors['429_rate']!.body, 'after_send', 0).retryable).toBe(true);
    expect(mapOpenAiError(503, fx.errors['503']!.body, 'after_send', 0).retryable).toBe(true);
    expect(mapOpenAiError(429, fx.errors['429_quota']!.body, 'after_send', 0).retryable).toBe(false);
  });
  it('redacts the key from provider text', () => {
    const k = mapOpenAiError(401, { error: { message: `bad ${KEY}` } }, 'after_send', 0, [KEY]);
    expect(JSON.stringify(k)).not.toContain(KEY);
  });
});

describe('openai manifests (06 §2.1)', () => {
  const all = [s26, f26, s25, f25];
  it.each(all.map((m) => [m.id, m] as const))('%s parses and is self-consistent', (_id, m) => {
    const parsed = ModelManifestSchema.parse(m);
    expect(checkManifestConsistency(parsed)).toEqual([]);
    expect(parsed.provider).toBe('openai');
    expect(parsed.modality).toBe('image');
    expect(parsed.sources.length).toBeGreaterThan(0);
  });
  it('has the four documented ids and no shut-down model', () => {
    expect(all.map((m) => m.providerModelId)).toEqual(['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'gpt-image-2.5-sunburst', 'gpt-image-2.5-flare']);
  });
  it('refs 1-16 via edits, no seed, n fixed at 1 and hidden (Q-V18-1)', () => {
    for (const m of all) {
      expect(m.capabilities.refs.images).toBe(16);
      expect(m.capabilities.seed.supported).toBe(false);
      expect(m.params.find((p) => p.key === 'n')).toMatchObject({ min: 1, max: 1, default: 1, hidden: true });
    }
  });
  it('2.5 limits are 20 IPM at the Build tier; 2.6 limits are UNVERIFIED', () => {
    expect(s25.limits.rpm).toBe(20);
    expect(f25.limits.rpm).toBe(20);
    expect(s26.limits.rpm).toBeNull();
    expect(s26.unverified).toEqual(expect.arrayContaining(['params.size', 'params.quality', 'limits', 'latency']));
    expect(f26.unverified).toEqual(expect.arrayContaining(['params.size', 'params.quality', 'limits']));
    for (const m of all) expect(m.unverified).toContain('latency');
  });
  it('safety_identifier is hidden', () => {
    expect(s26.params.find((p) => p.key === 'safety_identifier')).toMatchObject({ hidden: true });
  });
  it('the menu lists the models only when an OpenAI key is saved and valid (H3)', () => {
    const cat = (credentials: Array<{ provider: string; status: string }>) =>
      createCatalog({ './openai/models/a.ts': { manifest: s26 } }).availability(credentials as never)[0]!.available;
    expect(cat([])).toBe(false);
    expect(cat([{ provider: 'openai', status: 'valid' }])).toBe(true);
  });
});
