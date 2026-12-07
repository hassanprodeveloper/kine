// A shot video take on kling-3.0 runs submit -> poll -> download to `ready` through the tracker against a MockAgent fake (V18-T05).
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MockAgent } from 'undici';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, SecretStore, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { createDownloader } from '../../storage/download';
import { createTracker, type Tracker } from '../../tracker/tracker.module';
import { createKlingAdapter } from './adapter';
import { createKlingClient, KLING_BASE_URL } from './client';
import { manifest } from './models/kling-3-0';
import { createKlingTasks } from './tasks';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
const CDN = 'https://cdn.example.test';
let dir: string;
const engines: Engine[] = [];
const trackers: Tracker[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-klt-'))));
afterEach(async () => {
  for (const t of trackers.splice(0)) t.stop();
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});
const waitFor = async (ok: () => boolean, ms = 8_000): Promise<void> => {
  for (let t = 0; t < ms && !ok(); t += 10) await new Promise((r) => setTimeout(r, 10));
};

describe('kling through the tracker', () => {
  it('card.generate on kling-3.0: submit -> processing -> succeeded -> download -> ready', async () => {
    let now = 1_000_000;
    const pending = new Map<number, { at: number; cb: () => void }>();
    let nextTimer = 1;
    const timers: Timers = {
      setTimeout: (cb, ms) => {
        const id = nextTimer++;
        pending.set(id, { at: now + ms, cb });
        return id;
      },
      clearTimeout: (h) => void pending.delete(h as number),
    };
    const settle = () => new Promise((r) => setTimeout(r, 15));
    const advance = async (ms: number) => {
      const end = now + ms;
      await settle();
      for (;;) {
        const due = [...pending.entries()].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (due === undefined) break;
        pending.delete(due[0]);
        now = Math.max(now, due[1].at);
        due[1].cb();
        await settle();
      }
      now = end;
      await settle();
    };
    const listeners = new Set<(m: unknown) => void>();
    const sent: Envelope[] = [];
    const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
    const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => now }, timers, transport } as unknown as HostPorts;
    let projects!: ProjectService;
    const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
      host,
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, catalogModule, projectModule, probe],
    });
    engines.push(engine);
    const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
      const id = ulid();
      listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
      for (let i = 0; i < 200; i++) {
        const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
        if (r) return r;
        await new Promise((res) => setTimeout(res, 2));
      }
      throw new Error(`no result for ${type}`);
    };
    const created = ((await call('project.create', { name: 'Klt' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
    await call('project.open', { id: created.id }, 'app');
    const open: OpenProject = projects.current(created.id)!;
    const cardId = ulid();
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
      tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
      tx.sqlite
        .prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?,?)')
        .run('sh0', 's1', 'a0', 'SH01', 5, manifest.id, '{}', '{}', 'A fox runs across a rooftop at dusk');
      tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','shot_video','sh0')").run(cardId);
    });

    const agent = new MockAgent();
    agent.disableNetConnect();
    const secrets: SecretStore = { get: async () => 'placeholder-key' };
    const adapter = createKlingAdapter(manifest, createKlingTasks(createKlingClient({ secrets, dispatcher: agent })));
    const store: Record<string, number> = {};
    const tracker = createTracker({
      now: () => now,
      random: () => 0.5,
      timers,
      projects,
      catalog: { get: (id) => (id === manifest.id ? manifest : undefined) },
      adapterFor: (id) => (id === manifest.id ? adapter : undefined),
      pollSettingsFor: () => ({ qps: 2, idsPerCall: 50 }),
      settings: { get: () => ({ ...store }) as never, set: (_k, v) => void Object.assign(store, v) },
      downloader: createDownloader(),
      downloadDispatcher: agent,
    });
    trackers.push(tracker);
    tracker.attach(open);

    const api = agent.get(KLING_BASE_URL);
    const cdn = agent.get(CDN);
    const video = Buffer.from('v'.repeat(2048));
    const poll = { path: '/tasks?task_ids=kt-1', method: 'GET' as const };
    let body: Record<string, unknown> = {};
    api.intercept({ path: '/text-to-video/kling-3.0', method: 'POST' }).reply(200, (o) => {
      body = JSON.parse(String(o.body)) as Record<string, unknown>;
      return { code: 0, message: '', request_id: 'r', data: { id: 'kt-1', status: 'submitted' } };
    });
    api.intercept(poll).reply(200, { code: 0, data: [{ id: 'kt-1', status: 'processing' }] });
    api.intercept(poll).reply(200, { code: 0, data: [{ id: 'kt-1', status: 'succeeded', outputs: [{ type: 'video', url: `${CDN}/k.mp4` }] }] });
    cdn.intercept({ path: '/k.mp4' }).reply(200, video, { headers: { 'content-length': String(video.length) } });

    const g = await call('card.generate', { cardId }, `project:${created.id}`);
    expect(g.ok).toBe(true);
    const rows = (sql: string) => open.db.sqlite.prepare(sql).all() as Record<string, unknown>[];
    for (let i = 0; i < 40 && rows('SELECT state FROM attempt')[0]?.state !== 'ready'; i++) await advance(15_000);
    await waitFor(() => rows('SELECT state FROM attempt')[0]?.state === 'ready');

    expect(rows('SELECT state FROM attempt')[0]!.state).toBe('ready');
    expect(rows('SELECT provider_job_id, idem_key FROM job')[0]!.provider_job_id).toBe('kt-1');
    expect((body['options'] as { external_task_id: string }).external_task_id).toBe(rows('SELECT idem_key FROM job')[0]!.idem_key);
    expect(body['prompt']).toBe('A fox runs across a rooftop at dusk');
    expect(rows("SELECT state FROM asset WHERE role = 'take'")[0]!.state).toBe('ready');
    expect(existsSync(join(open.root, rows('SELECT rel_path FROM asset')[0]!.rel_path as string))).toBe(true);
    expect(rows('SELECT status FROM take')[0]!.status).toBe('ready');
  });
});
