// sound.search / sound.import (E5-T05a, A-E5-9) with a fake host RPC: the engine sends main the ciphertext only, never a plaintext key.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject } from '../../project/service';
import downloaderModule from '../../storage/downloader.module';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
const KEY_PLAIN = 'plain-freesound-key-0001';
const CIPHER = Buffer.from('opaque-ciphertext-bytes');
const CIPHER_B64 = CIPHER.toString('base64');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sound-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const credit = (soundId: number) => ({ source: 'freesound' as const, soundId, name: `Rain ${soundId}`, author: 'ann', license: 'cc0' as const, licenseName: 'Creative Commons 0', url: `https://freesound.org/people/ann/sounds/${soundId}/` });
const row = { soundId: 7, name: 'Rain 7', author: 'ann', license: 'cc0', licenseName: 'Creative Commons 0', durationMs: 2000, url: 'https://freesound.org/people/ann/sounds/7/' };

interface Rig {
  open: OpenProject;
  calls: { method: string; params: Record<string, unknown> }[];
  state: { hasKey: boolean; bytes: Buffer; failDownload: boolean };
  app(type: string, payload: unknown): Promise<Result>;
  call(type: string, payload: unknown): Promise<Result>;
}

async function boot(): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const rig = { calls: [], state: { hasKey: true, bytes: Buffer.from('mp3 bytes one '.repeat(100)), failDownload: false } } as unknown as Rig;
  let projects!: import('../../project/service').ProjectService;
  const fakes = defineModule({
    id: 'fakes',
    dependsOn: ['project', 'downloader'],
    init: (c) => {
      projects = c.get('projects');
      c.provide('credentials', { get: (p: string, k: string) => (p === 'freesound' && k === 'api_key' && rig.state.hasKey ? { ciphertext: CIPHER } : null), list: () => [] } as never);
      c.provide('hostRpc', {
        call: async (method: string, params: Record<string, unknown>) => {
          rig.calls.push({ method, params });
          if (method === 'freesound.search') return { count: 1, next: false, results: [row] };
          if (method === 'freesound.download') {
            if (rig.state.failDownload) {
              writeFileSync(params.destAbs as string, 'partial');
              throw Object.assign(new Error('Freesound error 500'), { kine: { code: 'provider_error', message: 'Freesound error 500', retryable: false, at: 1 } });
            }
            writeFileSync(params.destAbs as string, rig.state.bytes);
            return { credit: credit(params.soundId as number) };
          }
          throw new Error(`unexpected ${method}`);
        },
      } as never);
      c.get('downloader').setProbe(() => Promise.resolve({ durationMs: 2000, codec: 'mp3', container: 'mp3' }));
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, downloaderModule, fakes],
  });
  engines.push(engine);
  const send = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 300; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await send('project.create', { name: 'Snd' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await send('project.open', { id: created.id }, 'app');
  rig.open = projects.current(created.id)!;
  rig.app = (type, payload) => send(type, payload, 'app');
  rig.call = (type, payload) => send(type, payload, `project:${created.id}`);
  return rig;
}

const assets = (r: Rig) => r.open.db.sqlite.prepare("SELECT * FROM asset WHERE kind = 'audio'").all() as Record<string, unknown>[];
const filesUnder = (root: string): string[] => readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

describe('sound commands', () => {
  it('are registered with the right streams and schemas', () => {
    const reg = discoverCommands();
    expect(reg.get('sound.search')?.stream).toBe('app');
    expect(reg.get('sound.import')?.stream).toBe('project');
    expect(commandSchemas['sound.search']).toBeDefined();
    expect(commandSchemas['sound.import']).toBeDefined();
  });

  it('are refused without a stored key', async () => {
    const r = await boot();
    r.state.hasKey = false;
    for (const res of [await r.app('sound.search', { query: 'rain' }), await r.call('sound.import', { soundId: 7 })]) {
      expect(res.ok).toBe(false);
      if (!res.ok) expect([res.error.code, res.error.message]).toEqual(['auth_invalid', 'Add a Freesound API key']);
    }
    expect(r.calls).toEqual([]);
  });

  it('search passes query and page through and returns the rows', async () => {
    const r = await boot();
    const res = await r.app('sound.search', { query: 'rain', page: 3 });
    expect(res.ok).toBe(true);
    expect(res.ok && res.data).toEqual({ count: 1, next: false, results: [row] });
    expect(r.calls).toEqual([{ method: 'freesound.search', params: { ciphertextB64: CIPHER_B64, query: 'rain', page: 3 } }]);
    await r.app('sound.search', { query: 'wind' });
    expect(r.calls[1]!.params.page).toBe(1);
  });

  it('import creates one ready audio asset; a second import of the same bytes returns the same asset', async () => {
    const r = await boot();
    const a = await r.call('sound.import', { soundId: 7 });
    expect(a.ok).toBe(true);
    const first = (a as Extract<Result, { ok: true }>).data as { assetId: string; durationMs: number; name: string; credit: unknown };
    expect(first).toMatchObject({ durationMs: 2000, name: 'Rain 7', credit: credit(7) });
    const rows = assets(r);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: first.assetId, role: 'import', origin: 'imported', state: 'ready', mime: 'audio/mpeg', size_bytes: r.state.bytes.length });
    expect(String(rows[0]!.rel_path)).toMatch(/^imports\/.+\.mp3$/);
    expect(readFileSync(join(r.open.root, String(rows[0]!.rel_path)))).toEqual(r.state.bytes);

    const b = (await r.call('sound.import', { soundId: 7 })) as Extract<Result, { ok: true }>;
    expect((b.data as { assetId: string }).assetId).toBe(first.assetId);
    expect(assets(r)).toHaveLength(1);
    expect(filesUnder(r.open.root).filter((f) => f.endsWith('.mp3'))).toHaveLength(1);
    expect(filesUnder(join(r.open.root, 'tmp')).filter((f) => f.includes('freesound'))).toEqual([]);

    r.state.bytes = Buffer.from('different bytes '.repeat(50));
    const c = (await r.call('sound.import', { soundId: 8 })) as Extract<Result, { ok: true }>;
    expect((c.data as { assetId: string }).assetId).not.toBe(first.assetId);
    expect(assets(r)).toHaveLength(2);
  });

  it('a failed download leaves no row and no file', async () => {
    const r = await boot();
    r.state.failDownload = true;
    const res = await r.call('sound.import', { soundId: 7 });
    expect(res.ok).toBe(false);
    expect(assets(r)).toEqual([]);
    expect(filesUnder(r.open.root).filter((f) => f.endsWith('.part') || f.endsWith('.mp3'))).toEqual([]);
    expect(existsSync(join(r.open.root, 'imports')) ? readdirSync(join(r.open.root, 'imports')) : []).toEqual([]);
  });

  it('the payloads sent to the host carry the ciphertext, never a plaintext key', async () => {
    const r = await boot();
    await r.app('sound.search', { query: 'rain' });
    await r.call('sound.import', { soundId: 7 });
    expect(r.calls).toHaveLength(2);
    for (const c of r.calls) {
      expect(c.params.ciphertextB64).toBe(CIPHER_B64);
      expect(JSON.stringify(c)).not.toContain(KEY_PLAIN);
      expect(Object.keys(c.params)).not.toContain('key');
    }
  });
});
