// brain.options (FB1-T01b).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BackendStatusSchema, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../app/app-db.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { createFakeBackend } from '../llm/backends/fake';
import llmModule from '../llm/llm.module';
import { defineModule } from '../modules';
import { discoverQueries } from './registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-bopt-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const status = (backend: string, s: 'installed' | 'outdated' | 'not_installed') => BackendStatusSchema.parse({ backend, status: s, version: null, path: null, source: null, elapsedMs: 0 });

async function options(claude: 'installed' | 'outdated' | 'not_installed', fakeStatus?: 'not_installed') {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const probe = defineModule({
    id: 'probe',
    dependsOn: ['llm'],
    init(c) {
      const reg = c.get('llmRegistry');
      reg.get('claude-cli').detect = () => Promise.resolve(status('claude-cli', claude));
      const fake = createFakeBackend();
      if (fakeStatus) fake.detect = () => Promise.resolve(status('fake', fakeStatus));
      reg.register(fake);
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, llmModule, probe],
  });
  engines.push(engine);
  const id = ulid();
  listeners.forEach((cb) => cb({ kind: 'query', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: 'app', type: 'brain.options', payload: {} }));
  for (let i = 0; i < 100; i++) {
    const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
    if (r) return r;
    await new Promise((res) => setTimeout(res, 2));
  }
  throw new Error('no result');
}

describe('brain.options', () => {
  it('is registered on the app stream', () => {
    expect(discoverQueries().get('brain.options')?.stream).toBe('app');
  });

  it('lists installed backends with labelled models and five effort levels, and the default', async () => {
    const r = await options('installed');
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    const data = r.data as { providers: { id: string; models: unknown; effortLevels: string[] }[]; default: unknown };
    const claude = data.providers.find((p) => p.id === 'claude-cli')!;
    expect(claude.effortLevels).toEqual(['low', 'medium', 'high', 'xhigh', 'max']);
    expect(claude.models).toContainEqual({ id: 'sonnet', label: 'Sonnet' });
    expect(claude.models).toContainEqual({ id: 'claude-opus-5-5', label: 'Opus 5.5' });
    expect(data.providers.find((p) => p.id === 'fake')?.models).toBe('free-text');
    expect(data.providers.map((p) => [p.id, (p as { status?: string }).status])).toEqual([['claude-cli', 'installed'], ['fake', 'installed']]);
    expect(data.default).toEqual({ backend: 'claude-cli', model: 'opus', effort: 'medium' });
  });

  it('omits a backend that is not installed', async () => {
    const r = await options('not_installed');
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    expect((r.data as { providers: { id: string }[] }).providers.map((p) => p.id)).toEqual(['fake']);
  });

  it('lists an outdated backend with status outdated', async () => {
    const r = await options('outdated');
    if (!r.ok) throw new Error(JSON.stringify(r.error));
    const ps = (r.data as { providers: { id: string; status: string }[] }).providers;
    expect(ps.find((p) => p.id === 'claude-cli')?.status).toBe('outdated');
  });
});
