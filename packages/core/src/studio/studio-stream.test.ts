// V13-T03 (PL-73): the Home studio commands and queries run through the REAL engine dispatch on `project:<libraryId>`;
// the same envelopes on `app` are refused (engine.ts stream check). Not the fixture stub.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Paths } from '../host/ports';
import projectModule from '../project/project.module';
import studioLibraryModule from './library.module';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let engines: Engine[];
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-studio-stream-'));
  engines = [];
});
afterEach(async () => {
  for (const e of engines) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

type Result = Extract<Envelope, { kind: 'result' }>;

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const host = {
    process: { spawn: () => Promise.reject(new Error('no')) },
    clock: { now: () => 1234 },
    timers: { setTimeout: () => 0, clearTimeout: () => undefined },
    transport: {
      onMessage: (cb: (m: unknown) => void) => (listeners.add(cb), () => listeners.delete(cb)),
      post: (m: unknown) => void sent.push(m as Envelope),
      onReset: () => () => undefined,
    },
  } as unknown as HostPorts;
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'films'), resources: dir, temp: dir, migrations };
  const engine = await createEngine({ paths, host, boot: { devFlags: [], testMode: true }, modules: [appDbModule, projectModule, catalogModule, studioLibraryModule] });
  engines.push(engine);
  const call = async (kind: 'command' | 'query', stream: string, type: string, payload: unknown): Promise<Result> => {
    const id = ulid();
    const env = kind === 'command' ? { kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 } : { kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload };
    listeners.forEach((cb) => cb(env));
    for (let i = 0; i < 200; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r !== undefined) return r;
      await new Promise((res) => setTimeout(res, 5));
    }
    throw new Error(`no result for ${type}`);
  };
  return { call };
}

const generate = { modality: 'image', modelId: 'seedream-5.0-lite', prompt: 'a red fox', options: {}, references: [], refine: false };

describe('studio stream (PL-73)', () => {
  it('serves studio.* and a studio take report on project:<libraryId>, and refuses them on app', async () => {
    const { call } = await boot();
    const lib = await call('query', 'app', 'studio.library', {});
    expect(lib.ok).toBe(true);
    const projectId = (lib as { data: { projectId: string } }).data.projectId;
    const stream = `project:${projectId}`;

    const gen = await call('command', stream, 'studio.generate', generate);
    expect(JSON.stringify(gen)).toContain('"ok":true');
    const { takeIds } = (gen as { data: { takeIds: string[] } }).data;
    expect(await call('command', stream, 'studio.favorite', { takeId: takeIds[0], favorite: true })).toMatchObject({ ok: true });
    const hist = await call('query', stream, 'studio.history', { type: 'all', favorites: true, limit: 10 });
    expect(hist).toMatchObject({ ok: true });
    expect((hist as { data: { total: number } }).data.total).toBe(1);
    expect(await call('command', stream, 'take.reportIssue', { takeId: takeIds[0], note: 'too dark' })).toMatchObject({ ok: true });

    for (const [kind, type, payload] of [
      ['command', 'studio.generate', generate],
      ['command', 'studio.favorite', { takeId: takeIds[0], favorite: true }],
      ['query', 'studio.history', { type: 'all', favorites: false, limit: 10 }],
      ['command', 'take.reportIssue', { takeId: takeIds[0], note: 'x' }],
    ] as const) {
      expect(await call(kind, 'app', type, payload)).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    }
  });

  it('starting the engine twice keeps one library', async () => {
    const a = await boot();
    const first = ((await a.call('query', 'app', 'studio.library', {})) as { data: { projectId: string } }).data.projectId;
    await engines.pop()!.stop();
    const b = await boot();
    const second = ((await b.call('query', 'app', 'studio.library', {})) as { data: { projectId: string } }).data.projectId;
    expect(second).toBe(first);
  });
});
