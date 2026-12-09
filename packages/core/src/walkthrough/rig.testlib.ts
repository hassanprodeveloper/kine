// V11-T01: an engine for the headless walkthrough. App db, catalog, project, the downloader (probe stubbed), a stub media service
// (no ffmpeg), a fake vault and an LLM runner over the in-process fake backend, scripted per stage. It records every command and query type.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../test/fake-credentials';
import appDbModule from '../app/app-db.module';
import { appStreamModule } from '../app/app-stream.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { createFakeBackend, type FakeBackend, type FakeStep } from '../llm/backends/fake';
import { createLlmRegistry } from '../llm/registry';
import { createStepRunner } from '../llm/runner';
import { discoverSteps } from '../llm/steps/registry';
import { scriptApprovedModule } from '../llm/triggers/script-approved.module';
import { diagnosticsModule } from '../diagnostics/diagnostics.module';
import type { QcMeasured } from '../qc/checks';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import downloaderModule from '../storage/downloader.module';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');

export interface WalkRig {
  projectId: string;
  open: OpenProject;
  backend: FakeBackend;
  /** Command types in dispatch order (project.create/open included). */
  commands: string[];
  /** Query types in dispatch order. */
  queries: string[];
  /** Counts of calls that could reach a provider: process spawns. Always 0. */
  hostCalls: { spawn: number };
  /** Queues scripted LLM outcomes, consumed in call order. */
  script(...steps: unknown[]): void;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T = unknown>(type: string, payload: unknown): Promise<T>;
  /** A command on the app stream (project.close and other app-level commands). */
  okApp<T = unknown>(type: string, payload: unknown): Promise<T>;
  query<T = unknown>(type: string, payload?: unknown): Promise<T>;
  /** A query on the app stream (skill.list and other app-level queries). */
  queryApp<T = unknown>(type: string, payload?: unknown): Promise<T>;
  stop(): Promise<void>;
}

export const MEASURED: QcMeasured = { durationMs: 5000, hasAudio: true, black: [], silences: [], integratedLufs: -16 };
/** What the stub media service reports for the next `take.runQc`: a test sets `durationMs` to the shot's own length. */
export const qcMeasured: QcMeasured = { ...MEASURED };

export async function createWalkRig(): Promise<WalkRig> {
  const dir = mkdtempSync(join(tmpdir(), 'kine-walk-'));
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const commands: string[] = [];
  const queries: string[] = [];
  const hostCalls = { spawn: 0 };
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => (hostCalls.spawn++, Promise.reject(new Error('walkthrough: no process'))) }, clock: { now: () => Date.now() }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend();
  let projects!: ProjectService;
  const fakes = defineModule({
    id: 'walk-fakes',
    dependsOn: ['project', 'downloader'],
    init: (c) => {
      projects = c.get('projects');
      c.provide('credentials', fakeCredentials() as never);
      c.get('downloader').setProbe(() => Promise.resolve({ width: 1920, height: 1080, durationMs: 5000, codec: 'h264', container: 'mp4' }));
      c.provide('media', {
        status: () => ({ available: true }),
        enqueueTake: () => undefined,
        enqueueProbe: () => undefined,
        idle: async () => undefined,
        sampleFrames: async (a: { framesDirAbs: string }) => ({ reused: false, frames: [100, 300, 500].map((timeMs, index) => ({ index, timeMs, abs: join(a.framesDirAbs, `${index + 1}.jpg`) })) }),
        runQc: async () => ({ ...qcMeasured }),
      } as never);
      // No ffmpeg in the headless host: an export job is created and queued, and nothing runs it.
      c.provide('mediaExport', { startExport: () => undefined, retryDelivery: () => undefined, cancelExport: () => false, checkEncoders: async () => [], idle: async () => undefined } as never);
    },
  });
  const runnerModule = defineModule({
    id: 'llm-runner',
    dependsOn: ['project'],
    init(ctx) {
      const runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
      runner.attach(ctx.get('projects'));
      ctx.provide('llmRunner', runner);
      const registry = createLlmRegistry('fake');
      registry.register(backend);
      ctx.provide('llmRegistry', registry);
    },
  });
  const engine: Engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, appStreamModule, catalogModule, projectModule, downloaderModule, fakes, runnerModule, diagnosticsModule, scriptApprovedModule],
  });
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    (kind === 'command' ? commands : queries).push(type);
    listeners.forEach((cb) => cb({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) }));
    for (let i = 0; i < 3000; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('command', 'project.create', { name: 'Walkthrough', videoType: 'short_film' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const stream = `project:${created.id}`;
  const unwrap = <T>(type: string, r: Result): T => {
    if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
    return r.data as T;
  };
  return {
    projectId: created.id,
    open: projects.current(created.id)!,
    backend,
    commands,
    queries,
    hostCalls,
    script: (...steps) => backend.push(...(steps as FakeStep[])),
    call: (type, payload) => call('command', type, payload, stream),
    ok: async <T>(type: string, payload: unknown) => unwrap<T>(type, await call('command', type, payload, stream)),
    okApp: async <T>(type: string, payload: unknown) => unwrap<T>(type, await call('command', type, payload, 'app')),
    query: async <T>(type: string, payload: unknown = {}) => unwrap<T>(type, await call('query', type, payload, stream)),
    queryApp: async <T>(type: string, payload: unknown = {}) => unwrap<T>(type, await call('query', type, payload, 'app')),
    stop: async () => {
      await engine.stop();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Polls until `fn` returns a truthy value (background node work such as extraction and the shot split). */
export async function until<T>(fn: () => T | undefined | false | null, what: string): Promise<T> {
  for (let i = 0; i < 3000; i++) {
    const v = fn();
    if (v) return v;
    await new Promise((res) => setTimeout(res, 5));
  }
  throw new Error(`timed out waiting for ${what}`);
}
