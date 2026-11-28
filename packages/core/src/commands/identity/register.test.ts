// look.registerIdentity (Task 2.11): manual (re)registration of a locked character look.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createSubjectWithDefaultLook, userFields } from '../../domain/subjects';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import identityModule from '../../identity/identity.module';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import type { ControlPlaneClient } from '../../providers/byteplus/control-plane';
import { clearResultUrls, rememberResultUrl } from '../../tracker/result-urls';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
let engine: Engine | undefined;
let sent: Envelope[];
let listeners: Set<(m: unknown) => void>;
let projects: ProjectService;
let open: OpenProject;
let projectId: string;
let cpCalls: string[];

const fakeControlPlane = defineModule({
  id: 'byteplus-control-plane',
  init(ctx) {
    const client: ControlPlaneClient = {
      async call(action) {
        cpCalls.push(action);
        return { status: 200, json: { Result: { Id: action === 'CreateAssetGroup' ? 'g1' : 'a1', Status: 'Processing' } } };
      },
      async testAccess() {
        return { status: 'valid' };
      },
    };
    ctx.provide('byteplusControlPlane', client);
  },
});

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'kine-regcmd-'));
  sent = [];
  cpCalls = [];
  listeners = new Set();
  clearResultUrls();
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, fakeControlPlane, identityModule, probe],
  });
  const created = projects.create({ name: 'Cmd', root: join(dir, 'projects') });
  projectId = created.id;
  open = projects.open(projectId);
});
afterEach(async () => {
  await engine?.stop();
  engine = undefined;
  rmSync(dir, { recursive: true, force: true });
});

async function call(payload: unknown): Promise<Result> {
  const id = ulid();
  listeners.forEach((cb) =>
    cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: `project:${projectId}`, type: 'look.registerIdentity', payload, sentAt: 1 }),
  );
  for (let i = 0; i < 200; i++) {
    const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
    if (r) return r;
    await new Promise((res) => setTimeout(res, 2));
  }
  throw new Error('no result');
}

function seed(o: { kind?: 'character' | 'prop'; lock?: boolean } = {}): string {
  return open.tx((tx) => {
    const c = createSubjectWithDefaultLook(tx, { now: 1, emit: (i) => open.events.emit(i) }, { kind: o.kind ?? 'character', name: `N${ulid()}`, fields: userFields({}) });
    tx.sqlite.prepare("INSERT OR IGNORE INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES ('AS1','image','sheet','sheets/a.png','ready','generated',1)").run();
    if (o.lock !== false) tx.sqlite.prepare("UPDATE look SET locked_sheet_asset_id = 'AS1', locked_at = 1 WHERE id = ?").run(c.lookId);
    return c.lookId;
  });
}
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);

describe('look.registerIdentity', () => {
  it('is registered on the project stream with schemas', () => {
    expect(discoverCommands().get('look.registerIdentity')?.stream).toBe('project');
    expect(commandSchemas['look.registerIdentity']).toBeDefined();
  });

  it('registers a locked character look: result carries the identity id and pending, then it becomes processing', async () => {
    rememberResultUrl('AS1', 'https://cdn.example/a.png', Date.now() + 60_000);
    const lookId = seed();
    const r = await call({ lookId });
    expect(r.ok).toBe(true);
    const data = (r as Extract<Result, { ok: true }>).data as { lookId: string; identityId: string; status: string };
    expect(data).toMatchObject({ lookId, status: 'pending' });
    await new Promise((res) => setTimeout(res, 20));
    expect(open.db.sqlite.prepare('SELECT id, status, external_id FROM identity').get()).toEqual({ id: data.identityId, status: 'processing', external_id: 'a1' });
    expect(cpCalls).toEqual(['CreateAssetGroup', 'CreateAsset']);
  });

  it('a sheet without a live URL returns status failed (Q-2-25) and calls nothing', async () => {
    const r = await call({ lookId: seed() });
    expect((r as Extract<Result, { ok: true }>).data).toMatchObject({ status: 'failed' });
    expect(cpCalls).toEqual([]);
  });

  it('unlocked look, non-character look, unknown look -> invalid_request', async () => {
    expect(code(await call({ lookId: seed({ lock: false }) }))).toBe('invalid_request');
    expect(code(await call({ lookId: seed({ kind: 'prop' }) }))).toBe('invalid_request');
    expect(code(await call({ lookId: ulid() }))).toBe('invalid_request');
    expect(open.db.sqlite.prepare('SELECT COUNT(*) AS c FROM identity').get()).toEqual({ c: 0 });
  });
});
