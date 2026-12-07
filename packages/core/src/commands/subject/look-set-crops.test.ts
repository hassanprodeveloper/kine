// look.setCrops (V14-T03; 05 §7).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-lock-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
}

async function boot(name = 'Gen'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = (await call('command', 'project.create', { name }, 'app') as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  return {
    projectId: created.id,
    open,
    call: (type, payload) => call('command', type, payload, stream),
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}



const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const box = { x: 0, y: 0, w: 0.5, h: 0.5 };
const crops = { headshot: box, front: { ...box, x: 0.5 }, back: { ...box, y: 0.5 } };

describe('look.setCrops', () => {
  it('is refused for an unlocked look, stores and emits for a locked one, and rejects boxes outside the image', async () => {
    const r = await boot();
    const c = await r.ok<{ lookId: string }>('subject.create', { kind: 'character', name: 'Ana' });
    const refused = await r.call('look.setCrops', { lookId: c.lookId, crops });
    expect(refused.ok).toBe(false);
    const sql = r.open.db.sqlite;
    sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('A1','image','sheet','sheets/a.png','ready','generated',1)").run();
    sql.prepare("UPDATE look SET locked_sheet_asset_id = 'A1', locked_at = 1 WHERE id = ?").run(c.lookId);
    expect((await r.call('look.setCrops', { lookId: c.lookId, crops: { ...crops, back: { x: 0.8, y: 0, w: 0.5, h: 1 } } })).ok).toBe(false);
    expect(await r.ok('look.setCrops', { lookId: c.lookId, crops })).toEqual({ lookId: c.lookId });
    expect(JSON.parse(rows(r, 'SELECT panel_crops_json AS j FROM look WHERE id = ?', c.lookId)[0]!['j'] as string)).toEqual(crops);
    expect(rows(r, "SELECT 1 FROM event WHERE type = 'look.upserted' AND payload_json LIKE '%panel_crops%'").length).toBeGreaterThan(0);
  });
});
