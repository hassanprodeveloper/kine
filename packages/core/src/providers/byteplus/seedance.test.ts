// Seedance 2.5 adapter contract tests (Task 1.26): pure payload, submit classification inputs, status mapping.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PROMPT_SWITCHES, type ModelManifest } from '@kine/schema';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import { KineErrorException } from '../../errors';
import type { SecretStore } from '../../host/ports';
import { metaOf } from '../http';
import { evaluateRules } from '../rules';
import type { GenerationRequest, ProviderStatus } from '../types';
import { formatShotPrompt, type ShotFormatContext } from '../../prompt/format';
import { createBytePlusClient } from './client';
import { manifest } from './models/seedance-2-5';
import { createSeedanceAdapter, type SeedanceRef, type SeedanceRequest } from './seedance';

type Fx = { response?: { status: number; headers?: Record<string, string>; body: unknown }; request?: { body?: unknown } };
const fx = (name: string): Fx =>
  JSON.parse(readFileSync(join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/byteplus/seedance-2-5', name), 'utf8')) as Fx;

const KEY = 'placeholder-key-do-not-leak';
const NOW = 1_795_000_000_000;

function setup(m: ModelManifest = manifest) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const pool = agent.get('https://ark.ap-southeast.bytepluses.com');
  const secrets: SecretStore = { get: async () => KEY };
  const client = createBytePlusClient({ secrets, dispatcher: agent });
  const adapter = createSeedanceAdapter(m, client, { now: () => NOW, secrets });
  return { agent, pool, adapter };
}

const defaults = (): Record<string, unknown> => Object.fromEntries(manifest.params.map((p) => [p.key, p.default]));
function reqOf(over: Record<string, unknown> = {}, extra: Partial<SeedanceRequest> = {}): SeedanceRequest {
  return {
    modelId: manifest.id,
    modes: [],
    params: { ...defaults(), duration: 5, ...over },
    refs: { images: 0, videos: 0, audios: 0 },
    prompt: 'A fox runs across a rooftop at dusk',
    ...extra,
  };
}
const blocks = (r: GenerationRequest) => setup().adapter.validate(r).filter((i) => i.severity === 'block');
const SIGNAL = new AbortController().signal;
const errOf = async (p: Promise<unknown>): Promise<KineErrorException> => {
  const e = await p.then(() => undefined, (x: unknown) => x);
  expect(e).toBeInstanceOf(KineErrorException);
  return e as KineErrorException;
};

describe('SeedanceAdapter.buildPayload', () => {
  it('golden body for a text-only shot', () => {
    const { adapter } = setup();
    expect(adapter.buildPayload(reqOf(), [])).toEqual(fx('create-text-only.request.json').request!.body);
  });

  it('is pure: same input, same output, input untouched', () => {
    const { adapter } = setup();
    const r = reqOf();
    const before = JSON.stringify(r);
    expect(adapter.buildPayload(r, [])).toEqual(adapter.buildPayload(r, []));
    expect(JSON.stringify(r)).toBe(before);
  });

  it('omits output_format at mp4 and sends it for mov', () => {
    const { adapter } = setup();
    expect(adapter.buildPayload(reqOf(), [])).not.toHaveProperty('output_format');
    expect(adapter.buildPayload(reqOf({ output_format: 'mov' }), [])).toMatchObject({ output_format: 'mov' });
  });

  it('never sends seed, omni_reference_task_type (no refs) or draft=false', () => {
    const p = setup().adapter.buildPayload(reqOf({ seed: 42 }), []);
    expect(p).not.toHaveProperty('seed');
    expect(p).not.toHaveProperty('omni_reference_task_type');
    expect(p).not.toHaveProperty('draft');
  });

  it('sends draft=true with a 480p draft request', () => {
    expect(setup().adapter.buildPayload(reqOf({ draft: true, resolution: '480p' }), [])).toMatchObject({ draft: true, resolution: '480p' });
  });

  it('forces draft=false on a model without native draft (draft never sent, SE-3 not tripped)', () => {
    const noDraft: ModelManifest = { ...manifest, capabilities: { ...manifest.capabilities, draft: { kind: 'none' } } };
    const { adapter } = setup(noDraft);
    const r = reqOf({ draft: true, resolution: '720p' });
    expect(adapter.validate(r).filter((i) => i.severity === 'block')).toEqual([]);
    expect(adapter.buildPayload(r, [])).not.toHaveProperty('draft');
  });

  it('sends omni_reference_task_type and tagged content items only with references', () => {
    const { adapter } = setup();
    const refs: SeedanceRef[] = [
      { kind: 'image', token: 'Image 1', url: 'https://example.invalid/a.png', width: 1000, height: 1000, bytes: 1_000 },
      { kind: 'video', token: 'Video 1', url: 'asset://v1', durationSec: 5, bytes: 1_000 },
      { kind: 'audio', token: 'Audio 1', url: 'asset://a1', durationSec: 5, bytes: 1_000, format: 'mp3' },
    ];
    const p = adapter.buildPayload(reqOf({}, { modes: ['references'], refs: { images: 1, videos: 1, audios: 1 } }), refs) as { content: unknown[] };
    expect(p).toMatchObject({ omni_reference_task_type: 'auto' });
    expect(p.content).toEqual([
      { type: 'text', text: 'A fox runs across a rooftop at dusk' },
      { type: 'image_url', image_url: { url: 'https://example.invalid/a.png' }, role: 'reference_image' },
      { type: 'video_url', video_url: { url: 'asset://v1' }, role: 'reference_video' },
      { type: 'audio_url', audio_url: { url: 'asset://a1' }, role: 'reference_audio' },
    ]);
  });

  it('uses frame roles for first/last frames', () => {
    const refs: SeedanceRef[] = [
      { kind: 'first_frame', token: 'f', url: 'https://example.invalid/f.png' },
      { kind: 'last_frame', token: 'l', url: 'https://example.invalid/l.png' },
    ];
    const p = setup().adapter.buildPayload(reqOf({ ratio: 'adaptive' }, { modes: ['first_last'] }), refs) as { content: Array<{ role?: string }> };
    expect(p.content.map((c) => c.role)).toEqual([undefined, 'first_frame', 'last_frame']);
    expect(p).not.toHaveProperty('omni_reference_task_type');
  });

  it('frame mode drops look refs and sends ratio=adaptive (DL-34)', () => {
    const refs: SeedanceRef[] = [
      { kind: 'image', token: 'i', url: 'asset://look1' },
      { kind: 'first_frame', token: 'f', url: 'https://example.invalid/f.png' },
    ];
    const p = setup().adapter.buildPayload(reqOf({ ratio: '16:9' }), refs) as { ratio: string; content: Array<{ role?: string }> };
    expect(p.content.map((c) => c.role)).toEqual([undefined, 'first_frame']);
    expect(p.ratio).toBe('adaptive');
    expect(p).not.toHaveProperty('omni_reference_task_type');
  });

  it('rejects invalid settings with invalid_request', () => {
    const { adapter } = setup();
    for (const bad of [{ resolution: '999p' }, { resolution: undefined }, { duration: 3 }, { duration: 2.5 }, { ratio: '5:4' }, { generate_audio: 'yes' }]) {
      try {
        adapter.buildPayload(reqOf(bad), []);
        expect.unreachable(JSON.stringify(bad));
      } catch (e) {
        expect((e as KineErrorException).kine.code).toBe('invalid_request');
      }
    }
  });

  it('rejects an empty prompt', () => {
    expect(() => setup().adapter.buildPayload(reqOf({}, { prompt: '  ' }), [])).toThrowError(/prompt/);
  });
});

describe('SeedanceAdapter.validate', () => {
  it('accepts a default text-only request and -1 (auto) duration', () => {
    expect(blocks(reqOf())).toEqual([]);
    expect(blocks(reqOf({ duration: -1 }))).toEqual([]);
  });

  it('flags missing and unknown values', () => {
    expect(blocks(reqOf({ resolution: undefined })).map((i) => i.ruleId)).toContain('PARAM');
    expect(blocks(reqOf({ resolution: null })).length).toBe(1);
    expect(blocks(reqOf({ resolution: '8k' })).length).toBe(1);
    expect(blocks(reqOf({ duration: 31 })).length).toBe(1);
  });

  it('applies manifest rules (SE-3 draft needs 480p; count rules)', () => {
    expect(blocks(reqOf({ draft: true })).map((i) => i.ruleId)).toContain('SE-3');
    expect(blocks(reqOf({}, { refs: { images: 31, videos: 0, audios: 0 } })).map((i) => i.ruleId)).toContain('SE-8');
  });

  const video = (durationSec: number, bytes = 1_000_000): SeedanceRef => ({ kind: 'video', token: 'Video', url: 'asset://v', durationSec, bytes });
  const audio = (durationSec: number, o: Partial<SeedanceRef> = {}): SeedanceRef => ({ kind: 'audio', token: 'Audio', url: 'asset://a', durationSec, bytes: 1_000_000, format: 'mp3', ...o });
  const image = (o: Partial<SeedanceRef> = {}): SeedanceRef => ({ kind: 'image', token: 'Image', url: 'https://example.invalid/i.png', width: 1000, height: 1000, bytes: 1_000_000, ...o });
  const withFiles = (refFiles: SeedanceRef[]) =>
    reqOf({}, { modes: ['references'], refs: { images: refFiles.filter((r) => r.kind === 'image').length, videos: refFiles.filter((r) => r.kind === 'video').length, audios: refFiles.filter((r) => r.kind === 'audio').length }, refFiles });

  it('video refs: each 2-30 s, total <=30 s, <=200 MB', () => {
    expect(blocks(withFiles([video(2), video(30)]))).toHaveLength(1); // total 32 s
    expect(blocks(withFiles([video(2), video(28)]))).toEqual([]);
    expect(blocks(withFiles([video(1.9)]))).toHaveLength(1);
    expect(blocks(withFiles([video(31)]))).toHaveLength(2); // each + total
    expect(blocks(withFiles([video(10, 200_000_001)]))).toHaveLength(1);
    expect(blocks(withFiles([video(10, 200_000_000)]))).toEqual([]);
    expect(blocks(withFiles([{ kind: 'video', token: 'V', url: 'asset://v' }]))).toHaveLength(2); // numbers missing
  });

  it('two speakers: both voice refs go out as reference_audio items in token order (V14-T04)', () => {
    const refs = [audio(5, { token: 'Audio 1', url: 'asset://v1', format: 'wav' }), audio(6, { token: 'Audio 2', url: 'asset://v2', format: 'wav' })];
    const { adapter } = setup();
    const req = withFiles(refs);
    expect(blocks(req)).toEqual([]);
    const p = adapter.buildPayload(req, refs) as { content: Array<{ audio_url?: { url: string } }> };
    expect(p.content.filter((c) => c.audio_url).map((c) => c.audio_url!.url)).toEqual(['asset://v1', 'asset://v2']);
  });
  it('voice refs over the manifest count or total seconds block before any HTTP call (V14-T04)', () => {
    const wav = (n: number) => audio(n, { format: 'wav' });
    expect(blocks(withFiles([wav(10), wav(10), wav(10), wav(2)])).length).toBeGreaterThan(0); // 32 s total
    expect(blocks(withFiles([wav(15), wav(15), wav(15)]))).toHaveLength(1); // 45 s total
    const eleven = withFiles(Array.from({ length: 11 }, () => wav(2))); // the manifest's count rule SE-6 (at most 3)
    expect(evaluateRules(manifest, eleven).filter((i) => i.severity === 'block').map((i) => i.ruleId)).toContain('SE-6');
  });

  it('audio refs: wav|mp3, each 2-30 s, total <=30 s, <=15 MB', () => {
    expect(blocks(withFiles([audio(2), audio(28)]))).toEqual([]);
    expect(blocks(withFiles([audio(20), audio(20)]))).toHaveLength(1);
    expect(blocks(withFiles([audio(1)]))).toHaveLength(1);
    expect(blocks(withFiles([audio(5, { format: 'aac' })]))).toHaveLength(1);
    expect(blocks(withFiles([audio(5, { format: undefined, mime: 'audio/wav' })]))).toEqual([]);
    expect(blocks(withFiles([audio(5, { bytes: 15_000_001 })]))).toHaveLength(1);
  });

  it('image refs: ratio 0.4-2.5, sides 300-6000 px, <30 MB', () => {
    expect(blocks(withFiles([image()]))).toEqual([]);
    expect(blocks(withFiles([image({ width: 299 })]))).not.toEqual([]);
    expect(blocks(withFiles([image({ width: 6001, height: 3000 })]))).not.toEqual([]);
    expect(blocks(withFiles([image({ width: 3000, height: 1000 })]))).toHaveLength(1); // ratio 3
    expect(blocks(withFiles([image({ width: 1000, height: 3000 })]))).toHaveLength(1); // ratio 0.33
    expect(blocks(withFiles([image({ bytes: 30_000_001 })]))).toHaveLength(1);
    expect(blocks(withFiles([image({ width: undefined })]))).toHaveLength(1);
  });
});

describe('SeedanceAdapter.submit', () => {
  const body = (reqBody: unknown) => (reqBody === undefined ? undefined : JSON.parse(String(reqBody)));

  it('POSTs the golden body with Bearer auth and returns the id', async () => {
    const { pool, adapter } = setup();
    let seen: unknown;
    let auth = '';
    pool.intercept({ path: '/api/v3/contents/generations/tasks', method: 'POST' }).reply(200, (o) => {
      seen = body(o.body);
      auth = String((o.headers as Record<string, string>)['authorization']);
      return fx('create-200-id.json').response!.body;
    });
    const r = await adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'IDEM', signal: SIGNAL });
    expect(seen).toEqual(fx('create-text-only.request.json').request!.body);
    expect(auth).toBe(`Bearer ${KEY}`);
    expect(r).toEqual({ kind: 'accepted', providerJobId: 'cgt-20261128-placeholder-1', expiresAt: NOW + 172_800_000 });
    expect(JSON.stringify(seen)).not.toContain('IDEM'); // no client-reference field exists
  });

  it('falls back to task_id', async () => {
    const { pool, adapter } = setup();
    pool.intercept({ path: '/api/v3/contents/generations/tasks', method: 'POST' }).reply(200, fx('create-200-task_id.json').response!.body as object);
    expect(await adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL })).toMatchObject({ providerJobId: 'cgt-20261128-placeholder-2' });
  });

  it('2xx without id throws submit_unconfirmed tagged after_send', async () => {
    const { pool, adapter } = setup();
    pool.intercept({ path: '/api/v3/contents/generations/tasks', method: 'POST' }).reply(200, fx('create-200-no-id.json').response!.body as object);
    const e = await errOf(adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL }));
    expect(e.kine.code).toBe('submit_unconfirmed');
    expect(metaOf(e)).toMatchObject({ phase: 'after_send', status: 200 });
  });

  it('propagates provider errors with phase/status meta (4xx and 5xx)', async () => {
    const { pool, adapter } = setup();
    const f4 = fx('create-400-InvalidParameter.json').response!;
    pool.intercept({ path: '/api/v3/contents/generations/tasks', method: 'POST' }).reply(f4.status, f4.body as object);
    const e4 = await errOf(adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL }));
    expect(e4.kine.code).toBe('invalid_request');
    expect(metaOf(e4)).toMatchObject({ phase: 'after_send', status: 400 });
    const f5 = fx('create-500.json').response!;
    pool.intercept({ path: '/api/v3/contents/generations/tasks', method: 'POST' }).reply(f5.status, f5.body as object);
    const e5 = await errOf(adapter.submit(adapter.buildPayload(reqOf(), []), { idemKey: 'k', signal: SIGNAL }));
    expect(metaOf(e5)).toMatchObject({ phase: 'after_send', status: 500 });
  });
});

describe('SeedanceAdapter.getStatus / extractResult', () => {
  const task = (id: string) => ({ path: `/api/v3/contents/generations/tasks/${id}`, method: 'GET' as const });

  it('single id: queued and running', async () => {
    const { pool, adapter } = setup();
    pool.intercept(task('t1')).reply(200, fx('get-queued.json').response!.body as object);
    pool.intercept(task('t2')).reply(200, fx('get-running.json').response!.body as object);
    const m = await adapter.getStatus(['t1', 't2']);
    expect(m.get('t1')).toMatchObject({ state: 'queued', raw: 'queued' });
    expect(m.get('t2')).toMatchObject({ state: 'running', raw: 'running' });
  });

  it('succeeded with video_url: result with url, last frame, usage, 24 h expiry', async () => {
    const { pool, adapter } = setup();
    pool.intercept(task('t1')).reply(200, fx('get-succeeded.json').response!.body as object);
    const s = (await adapter.getStatus(['t1'])).get('t1')!;
    expect(s.state).toBe('succeeded');
    expect(s.result).toEqual({
      outputs: [{ url: 'https://example.invalid/video.mp4', mime: 'video/mp4' }],
      lastFrameUrl: 'https://example.invalid/last.png',
      usage: { completion_tokens: 108900, total_tokens: 108900 },
      urlExpiresAt: 1_795_000_000_000 + 86_400_000,
    });
    expect(adapter.extractResult(s)).toBe(s.result);
  });

  it('succeeded WITHOUT video_url stays running (never failed)', async () => {
    const { pool, adapter } = setup();
    pool.intercept(task('t1')).reply(200, fx('get-succeeded-no-url.json').response!.body as object);
    const s = (await adapter.getStatus(['t1'])).get('t1')!;
    expect(s.state).toBe('running');
    expect(s.raw).toBe('succeeded');
    expect(s.result).toBeUndefined();
    expect(() => adapter.extractResult(s)).toThrowError();
  });

  it('tolerates success synonyms succeed/completed', async () => {
    const { pool, adapter } = setup();
    for (const [id, st] of [['t1', 'succeed'], ['t2', 'completed']] as const)
      pool.intercept(task(id)).reply(200, { id, status: st, content: { video_url: 'https://example.invalid/x.mp4' } });
    const m = await adapter.getStatus(['t1', 't2']);
    expect([m.get('t1')!.state, m.get('t2')!.state]).toEqual(['succeeded', 'succeeded']);
  });

  it('failed maps the provider error (Output* is content_rejected, redacted)', async () => {
    const { pool, adapter } = setup();
    pool.intercept(task('t1')).reply(200, fx('get-failed-output-sensitive.json').response!.body as object);
    const s = (await adapter.getStatus(['t1'])).get('t1')!;
    expect(s.state).toBe('failed');
    expect(s.error).toMatchObject({ code: 'content_rejected', providerCode: 'OutputVideoSensitiveContentDetected' });
  });

  it('redacts the API key from a failed poll error', async () => {
    const { pool, adapter } = setup();
    pool.intercept(task('t1')).reply(200, { id: 't1', status: 'failed', error: { code: 'InvalidParameter', message: `bad key ${KEY} used` } });
    const s = (await adapter.getStatus(['t1'])).get('t1')!;
    expect(JSON.stringify(s.error)).not.toContain(KEY);
    expect(s.error?.message).toContain('<REDACTED>');
  });

  it('failed without an error body is provider_error; cancelled and expired pass through', async () => {
    const { pool, adapter } = setup();
    pool.intercept(task('t1')).reply(200, { id: 't1', status: 'failed' });
    pool.intercept(task('t2')).reply(200, { id: 't2', status: 'cancelled' });
    pool.intercept(task('t3')).reply(200, { id: 't3', status: 'expired' });
    const m = await adapter.getStatus(['t1', 't2', 't3']);
    expect(m.get('t1')!.error?.code).toBe('provider_error');
    expect(m.get('t2')!.state).toBe('cancelled');
    expect(m.get('t3')!.state).toBe('expired');
  });

  it('unknown raw status is treated as running, not failed', async () => {
    const { pool, adapter } = setup();
    pool.intercept(task('t1')).reply(200, { id: 't1', status: 'weird' });
    expect((await adapter.getStatus(['t1'])).get('t1')).toMatchObject({ state: 'running', raw: 'weird' });
  });

  it('more than 8 ids go through one list-by-ids call (docs-only, UNVERIFIED)', async () => {
    const { pool, adapter } = setup();
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
    const f = fx('list-by-ids.json');
    let seenPath = '';
    pool
      .intercept({ path: (p) => p.startsWith('/api/v3/contents/generations/tasks?'), method: 'GET' })
      .reply(200, (o) => {
        seenPath = o.path;
        return f.response!.body;
      });
    const m = await adapter.getStatus(ids);
    expect(seenPath).toBe(`/api/v3/contents/generations/tasks?${ids.map((i) => `filter.task_ids=${i}`).join('&')}&page_size=500`);
    expect(m.get('a')!.state).toBe('running');
    expect(m.get('b')!.state).toBe('succeeded');
    expect(m.has('c')).toBe(false);
  });

  it('extractResult passes a ProviderResult through', () => {
    const r = { outputs: [{ url: 'u', mime: 'video/mp4' }] };
    expect(setup().adapter.extractResult(r)).toBe(r);
    const noResult: ProviderStatus = { state: 'running', raw: 'running' };
    expect(() => setup().adapter.extractResult(noResult)).toThrowError();
  });
});

describe('byteplus module adapter registry', () => {
  it('serves a SeedanceAdapter for seedance manifests only', async () => {
    const { createAdapterRegistry } = await import('../adapters');
    const { default: bytePlusModule } = await import('./byteplus.module');
    const catalog = { get: (id: string) => (id === manifest.id ? manifest : undefined), models: () => [manifest], availability: () => [] };
    const reg = createAdapterRegistry(() => catalog);
    const services = { adapters: reg, secretStore: { get: async () => KEY } } as Record<string, unknown>;
    bytePlusModule.init({
      boot: { testMode: false },
      get: (k: string) => services[k],
      provide: (k: string, v: unknown) => void (services[k] = v),
    } as never);
    const a = reg.for('seedance-2.5');
    expect(a?.manifest.id).toBe('seedance-2.5');
    expect(reg.for('seedance-2.5')).toBe(a);
    expect(reg.for('nope')).toBeUndefined();
    expect(reg.pollSettings('byteplus')).toEqual({ qps: 10, idsPerCall: 1, list: { threshold: 8, maxIds: 500, qps: 1 } });
  });
});

describe('SeedanceAdapter finalize (06 §3.1, SE-3)', () => {
  const fin = (resolution: string) => reqOf({ resolution, draft_task_id: 'cgt-draft-1' });
  it('sends only the model, the draft_task item, the resolution and the fixed params', () => {
    const { adapter } = setup();
    expect(adapter.buildPayload(fin('1080p'), [])).toEqual({
      model: manifest.providerModelId,
      content: [{ type: 'draft_task', draft_task: { id: 'cgt-draft-1' } }],
      resolution: '1080p',
      return_last_frame: true,
      watermark: false,
    });
  });
  it('blocks a finalize below 1080p', () => {
    const { adapter } = setup();
    expect(adapter.validate(fin('720p')).some((i) => i.severity === 'block' && i.ruleId === 'SE-3')).toBe(true);
    expect(adapter.validate(fin('4k'))).toEqual([]);
  });
});

describe('SeedanceAdapter.listForReconcile (07, V13-T09)', () => {
  it('lists with filter.model + page_size=100 and keeps only the submit window', async () => {
    const { pool, adapter } = setup();
    pool
      .intercept({ path: `/api/v3/contents/generations/tasks?filter.model=${encodeURIComponent(manifest.providerModelId)}&page_size=100`, method: 'GET' })
      .reply(200, {
        items: [
          { id: 'in', created_at: 1000, resolution: '720p', ratio: '16:9', duration: 5, draft: false },
          { id: 'late', created_at: 5000 },
          { task_id: 'also-in', created_at: 1100 },
        ],
      });
    const got = await adapter.listForReconcile({ model: 'm', since: 995_000, until: 1_120_000, idemKey: 'k' });
    expect(got).toEqual([
      { providerJobId: 'in', createdAt: 1_000_000, resolution: '720p', ratio: '16:9', duration: 5, draft: false },
      { providerJobId: 'also-in', createdAt: 1_100_000, resolution: undefined, ratio: undefined, duration: undefined, draft: undefined },
    ]);
  });
});

describe('SeedanceAdapter.formatPrompt (V7-T04)', () => {
  it('equals formatShotPrompt for the same input', () => {
    const spec = { subjectAction: 'A fox runs.', shotSize: 'MS', cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null, environment: null, dialogue: [], sound: null, durationSec: 5, references: [], continuityNotes: null, negative: 'blur' } as never;
    const ctx: ShotFormatContext = { manifest, constants: null, continuity: null, refs: [], subjects: [], switches: DEFAULT_PROMPT_SWITCHES, style: { inVideoPrompts: false, text: null, lockAxes: null }, cameraLock: null, dialogueLanguage: 'English', promptOverride: null };
    expect(setup().adapter.formatPrompt(spec, [], ctx)).toEqual(formatShotPrompt(spec, [], ctx));
  });
});
