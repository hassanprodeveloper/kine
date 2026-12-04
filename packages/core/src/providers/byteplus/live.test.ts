// Owner-run live check (V18-T07, Q-V18-4): one minimal generation per byteplus manifest through its adapter.
// Runs only with KINE_LIVE_PROVIDERS=1 and KINE_LIVE_BYTEPLUS_KEY; never in `pnpm verify`, never reads the vault, never logs the key.
// Writes the redacted request/response to test/fixtures/byteplus/<manifest-id>/live-minimal.json (14 §4).
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import adaptersModule from '../adapters.module';
import type { AdapterRegistry } from '../adapters';
import type { GenerationRequest, ModelAdapter, ProviderResult, ProviderStatus } from '../types';
import bytePlusModule from './byteplus.module';

const KEY = process.env['KINE_LIVE_BYTEPLUS_KEY'];
const ENABLED = process.env['KINE_LIVE_PROVIDERS'] === '1' && !!KEY;
const PROVIDER = 'byteplus';
const TIMEOUT_MS = 10 * 60_000;

/** 14 §4 redaction: URLs -> <URL>, long base64 -> <B64:sha256>, the key and auth headers dropped. */
function redact(v: unknown): unknown {
  if (typeof v === 'string') {
    if (KEY && v.includes(KEY)) return '<KEY>';
    if (/^(https?:|data:)/.test(v)) return '<URL>';
    if (v.length > 256 && /^[A-Za-z0-9+/=_-]+$/.test(v)) return `<B64:${createHash('sha256').update(v).digest('hex')}>`;
    return v;
  }
  if (Array.isArray(v)) return v.map(redact);
  if (v !== null && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).filter(([k]) => !/^(authorization|api[-_]?key|x-api-key|x-goog-api-key)$/i.test(k)).map(([k, x]) => [k, redact(x)]));
  }
  return v;
}

describe.skipIf(!ENABLED)('live byteplus', () => {
  const engines: Engine[] = [];
  afterAll(async () => {
    for (const e of engines) await e.stop();
  });

  async function rig(): Promise<{ adapters: AdapterRegistry; models: string[] }> {
    // The key comes from the environment only; nothing here touches the vault.
    const secretStore: SecretStore = { get: async () => KEY ?? null };
    let adapters!: AdapterRegistry;
    let models: string[] = [];
    const probe = defineModule({
      id: 'live-probe',
      dependsOn: ['catalog', 'adapters', PROVIDER],
      init(ctx) {
        adapters = ctx.get('adapters');
        models = ctx.get('catalog').models().filter((m) => m.provider === PROVIDER).map((m) => m.id);
      },
    });
    const secrets = defineModule({ id: 'live-secrets', init: (ctx) => ctx.provide('secretStore', secretStore) });
    const host = {
      process: { spawn: () => Promise.reject(new Error('no')) },
      clock: { now: () => Date.now() },
      timers: { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (h: never) => clearTimeout(h) },
      transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined },
    } as unknown as HostPorts;
    const engine = await createEngine({
      paths: { userData: '/u', projectsRoot: '/p', resources: '/r', temp: '/t', migrations: '/m' },
      host,
      boot: { devFlags: [], testMode: false },
      modules: [secrets, catalogModule, adaptersModule, bytePlusModule, probe],
    });
    engines.push(engine);
    return { adapters, models };
  }

  /** Defaults for every param; the shortest duration and lowest listed resolution; `n` stays 1. */
  function minimalRequest(a: ModelAdapter): GenerationRequest & { prompt: string } {
    const m = a.manifest;
    const params: Record<string, unknown> = {};
    for (const p of m.params) params[p.key] = p.default;
    if (m.capabilities.durations) params['duration'] = m.capabilities.durations.min;
    const res = m.capabilities.resolutions[0];
    if (res !== undefined && m.params.some((p) => p.key === 'resolution')) params['resolution'] = res;
    return { modelId: m.id, modes: [], params, refs: { images: 0, videos: 0, audios: 0 }, prompt: 'A single red apple on a white table, soft light.' };
  }

  it('sends one minimal generation per manifest', { timeout: TIMEOUT_MS * 4 }, async () => {
    const { adapters, models } = await rig();
    expect(models.length).toBeGreaterThan(0);
    for (const id of models) {
      const a = adapters.for(id);
      expect(a, `adapter for ${id}`).toBeDefined();
      if (a === undefined) continue;
      const req = minimalRequest(a);
      const blocks = a.validate(req).filter((i) => i.severity === 'block');
      expect(blocks, `${id} pre-flight`).toEqual([]);
      const payload = a.buildPayload(req, []);
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      const sub = await a.submit(payload, { idemKey: `live-${Date.now()}`, signal });
      let response: ProviderResult | ProviderStatus;
      if (sub.kind === 'completed') response = sub.result;
      else {
        let st: ProviderStatus | undefined;
        const end = Date.now() + TIMEOUT_MS;
        while (Date.now() < end) {
          st = (await a.getStatus([sub.providerJobId])).get(sub.providerJobId);
          if (st && !['queued', 'running'].includes(st.state)) break;
          await new Promise((r) => setTimeout(r, 5000));
        }
        expect(st, `${id} status`).toBeDefined();
        response = st as ProviderStatus;
      }
      const dir = join(__dirname, '../../../test/fixtures', PROVIDER, id);
      mkdirSync(dir, { recursive: true });
      const fixture = { recordedAt: new Date().toISOString(), synthetic: false, model: id, scenario: 'minimal', request: redact(payload), response: redact(response) };
      writeFileSync(join(dir, 'live-minimal.json'), JSON.stringify(fixture, null, 2) + '\n');
      const state = 'state' in response ? response.state : 'succeeded';
      expect(state, `${id} ended ${state}`).toBe('succeeded');
    }
  });
});
