// Kling adapter (V18-T05): endpoint selection, body goldens (synthetic fixtures test/fixtures/kling/<id>/*.json), rules KL-1…KL-8, submit with the idem key.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ModelManifest } from '@kine/schema';
import { MockAgent } from 'undici';
import { describe, expect, it } from 'vitest';
import type { SecretStore } from '../../host/ports';
import type { ResolvedRef } from '../types';
import { createKlingAdapter, type KlingRequest } from './adapter';
import { createKlingClient, KLING_BASE_URL } from './client';
import { manifest as k40 } from './models/kling-4-0';
import { manifest as k30 } from './models/kling-3-0';
import { manifest as k30o } from './models/kling-3-0-omni';
import { manifest as k30t } from './models/kling-3-0-turbo';
import { manifest as o1 } from './models/kling-o1';
import { createKlingTasks } from './tasks';

const FX = join(fileURLToPath(new URL('.', import.meta.url)), '../../../test/fixtures/kling');
const byId: Record<string, ModelManifest> = { 'kling-3.0': k30, 'kling-3.0-omni': k30o, 'kling-o1': o1 };
const secrets: SecretStore = { get: async () => 'placeholder-key' };
const json = { headers: { 'content-type': 'application/json' } };

function rig(m: ModelManifest) {
  const agent = new MockAgent();
  agent.disableNetConnect();
  const tasks = createKlingTasks(createKlingClient({ secrets, dispatcher: agent, now: () => 1 }), { now: () => 1 });
  return { pool: agent.get(KLING_BASE_URL), adapter: createKlingAdapter(m, tasks, () => 1) };
}

const counts = (refs: ResolvedRef[]) => ({ images: refs.filter((r) => r.kind === 'image').length, videos: refs.filter((r) => r.kind === 'video').length, audios: 0 });
const req = (m: ModelManifest, refs: ResolvedRef[], over: Partial<KlingRequest> = {}): KlingRequest => ({
  modelId: m.id,
  modes: [],
  params: { resolution: m.capabilities.resolutions?.[0] ?? '720p', aspect_ratio: '16:9', duration: 5, audio: 'off' },
  refs: counts(refs),
  prompt: 'A fox runs',
  refFiles: refs,
  ...over,
});
const frame = (kind: 'first_frame' | 'last_frame'): ResolvedRef => ({ kind, token: 'Image 1', url: `https://img.test/${kind}.png` });
const el = (n: number): ResolvedRef => ({ kind: 'image', token: `Image ${n}`, elementId: String(n), elementName: `E${n}` });
const img = (n: number): ResolvedRef => ({ kind: 'image', token: `Image ${n}`, url: `https://img.test/${n}.png` });
const ids = (issues: { ruleId: string; severity: string }[]) => issues.filter((i) => i.severity === 'block').map((i) => i.ruleId);

describe('goldens', () => {
  const cases = Object.keys(byId).flatMap((id) => readdirSync(join(FX, id)).map((f) => [id, f] as const));
  it('has the six card goldens', () => expect(cases.length).toBe(6));
  it.each(cases)('%s/%s: payload, then submit carries options.external_task_id', async (id, file) => {
    const fx = JSON.parse(readFileSync(join(FX, id, file), 'utf8')) as { request: { prompt: string; params: Record<string, unknown>; refs: ResolvedRef[] }; expect: { path: string; body: Record<string, unknown> } };
    const m = byId[id]!;
    const { adapter, pool } = rig(m);
    const r = req(m, fx.request.refs, { params: fx.request.params, prompt: fx.request.prompt });
    expect(ids(adapter.validate(r))).toEqual([]);
    const p = adapter.buildPayload(r, fx.request.refs);
    expect(p).toEqual(fx.expect);
    expect(JSON.stringify(p)).not.toContain('negative_prompt');
    let sent: Record<string, unknown> = {};
    pool.intercept({ path: fx.expect.path, method: 'POST' }).reply((o) => {
      sent = JSON.parse(String(o.body)) as Record<string, unknown>;
      return { statusCode: 200, data: JSON.stringify({ code: 0, data: { id: 'kt-9', status: 'submitted' } }), responseOptions: json };
    });
    const res = await adapter.submit(p, { idemKey: 'idem-7', signal: new AbortController().signal });
    expect(res).toEqual({ kind: 'accepted', providerJobId: 'kt-9' });
    expect(sent).toEqual({ ...fx.expect.body, options: { watermark_info: { enabled: false }, external_task_id: 'idem-7' } });
  });
});

describe('payload details', () => {
  it('negative text goes inline as "Avoid: …" (KL-7)', () => {
    const { adapter } = rig(k30);
    const p = adapter.buildPayload(req(k30, [], { negative: 'blur' }), []);
    expect((p['body'] as { prompt: string }).prompt).toBe('A fox runs\nAvoid: blur');
  });
  it('kling-3.0 with reference images is blocked (no omni path)', () => {
    const { adapter } = rig(k30);
    expect(ids(adapter.validate(req(k30, [frame('first_frame'), img(1)])))).toContain('KL-2');
  });
  it('4.0 I2V omits aspect_ratio and audio unless omni; 4.0 with refs goes omni', () => {
    const { adapter } = rig(k40);
    const i2v = adapter.buildPayload(req(k40, [frame('first_frame')], { params: { resolution: '1080p', aspect_ratio: '16:9', duration: 5, audio: 'native', dynamic_range: 'sdr' } }), []);
    expect(i2v['path']).toBe('/image-to-video/kling-4.0');
    expect((i2v['body'] as { settings: object }).settings).toEqual({ resolution: '1080p', duration: 5, dynamic_range: 'sdr' });
    const omni = adapter.buildPayload(req(k40, [img(1)], { params: { resolution: '1080p', aspect_ratio: '16:9', duration: 5, audio: 'native', dynamic_range: 'sdr' } }), []);
    expect(omni['path']).toBe('/omni-video/kling-4.0');
    expect((omni['body'] as { settings: { audio: string } }).settings.audio).toBe('native');
  });
  it('an unknown idem lookup returns no candidate; a found one returns one', async () => {
    const { adapter, pool } = rig(k30);
    pool.intercept({ path: '/tasks?external_task_ids=i1', method: 'GET' }).reply(200, { code: 0, data: [] }, json);
    pool.intercept({ path: '/tasks?external_task_ids=i2', method: 'GET' }).reply(200, { code: 0, data: [{ id: 'kt-2', status: 'processing' }] }, json);
    const q = { model: 'kling-3.0', since: 0, until: 1 };
    expect(await adapter.listForReconcile({ ...q, idemKey: 'i1' })).toEqual([]);
    expect(await adapter.listForReconcile({ ...q, idemKey: 'i2' })).toEqual([{ providerJobId: 'kt-2' }]);
  });
  it('has no cancel and is async', () => {
    const { adapter } = rig(k30);
    expect(adapter.mode).toBe('async');
    expect((adapter as { cancel?: unknown }).cancel).toBeUndefined();
  });
});

describe('rule blocks', () => {
  it('KL-1: a last frame alone', () => {
    const { adapter } = rig(k30);
    expect(ids(adapter.validate(req(k30, [frame('last_frame')])))).toContain('KL-1');
  });
  it('KL-5: first + last frame on 3.0-turbo', () => {
    const { adapter } = rig(k30t);
    expect(ids(adapter.validate(req(k30t, [frame('first_frame'), frame('last_frame')])))).toContain('KL-5');
  });
  it('KL-6: native audio on o1', () => {
    const { adapter } = rig(o1);
    expect(ids(adapter.validate(req(o1, [], { params: { resolution: '720p', aspect_ratio: '16:9', duration: 5, audio: 'native' } })))).toContain('KL-6');
  });
  it('KL-8: 4 elements on 3.0 I2V; 3 are fine', () => {
    const { adapter } = rig(k30);
    expect(ids(adapter.validate(req(k30, [frame('first_frame'), el(1), el(2), el(3), el(4)])))).toContain('KL-8');
    expect(ids(adapter.validate(req(k30, [frame('first_frame'), el(1), el(2), el(3)])))).toEqual([]);
  });
  it('an over-long prompt blocks (KL-4)', () => {
    const { adapter } = rig(k30);
    expect(ids(adapter.validate(req(k30, [], { prompt: 'x'.repeat(3073) })))).toContain('KL-4');
  });
  it('a video without a public URL blocks', () => {
    const { adapter } = rig(k30o);
    expect(ids(adapter.validate(req(k30o, [{ kind: 'video', token: 'Video 1', url: 'data:video/mp4;base64,AA' }])))).toContain('KL-VIDEO');
  });
});
