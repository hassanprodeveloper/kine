// identity module (Task 2.11, Q-2-54): service wiring, resume on project open, timer cleared on close.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createSubjectWithDefaultLook, userFields } from '../domain/subjects';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { ProjectService } from '../project/service';
import type { ControlPlaneAction, ControlPlaneClient } from '../providers/byteplus/control-plane';
import { clearResultUrls, rememberResultUrl } from '../tracker/result-urls';
import identityModule, { type IdentityRegistrationService } from './identity.module';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let engine: Engine | undefined;
let timerQueue: { cb: () => void; ms: number }[];
let calls: ControlPlaneAction[];
let status: string;
let failGet: string | undefined;

const fakeControlPlane = defineModule({
  id: 'byteplus-control-plane',
  init(ctx) {
    const client: ControlPlaneClient = {
      async call(action, body) {
        calls.push(action);
        if (action === 'CreateAssetGroup') return { status: 200, json: { Result: { Id: 'g1' } } };
        if (action === 'CreateAsset') return { status: 200, json: { Result: { Id: 'a1' } } };
        if (failGet !== undefined) throw new Error(failGet);
        return { status: 200, json: { Result: { Id: (body as { Id: string }).Id, Status: status } } };
      },
      async testAccess() {
        return { status: 'valid' };
      },
    };
    ctx.provide('byteplusControlPlane', client);
  },
});

async function boot(): Promise<{ projects: ProjectService; svc: () => IdentityRegistrationService }> {
  const timers: Timers = {
    setTimeout: (cb, ms) => {
      const t = { cb, ms };
      timerQueue.push(t);
      return t;
    },
    clearTimeout: (h) => void (timerQueue = timerQueue.filter((t) => t !== h)),
  };
  const transport: Transport = { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  let svc!: IdentityRegistrationService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project', 'identity'], init: (c) => void ((projects = c.get('projects')), (svc = c.get('identityRegistration'))) });
  engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, fakeControlPlane, identityModule, probe],
  });
  return { projects, svc: () => svc };
}
const flush = async (): Promise<void> => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-identmod-'));
  timerQueue = [];
  calls = [];
  status = 'Processing';
  failGet = undefined;
  clearResultUrls();
});
afterEach(async () => {
  await engine?.stop();
  engine = undefined;
  rmSync(dir, { recursive: true, force: true });
});

describe('identity module', () => {
  it('provides identityRegistration.start, which registers a locked look and rejects a closed project', async () => {
    const { projects, svc: getSvc } = await boot();
    const created = projects.create({ name: 'M', root: join(dir, 'projects') });
    const open = projects.open(created.id);
    const lookId = open.tx((tx) => {
      const c = createSubjectWithDefaultLook(tx, { now: 1, emit: (i) => open.events.emit(i) }, { kind: 'character', name: 'Ali', fields: userFields({}) });
      tx.sqlite.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES ('AS1','image','sheet','sheets/a.png','ready','generated',1)").run();
      tx.sqlite.prepare("UPDATE look SET locked_sheet_asset_id = 'AS1', locked_at = 1 WHERE id = ?").run(c.lookId);
      return c.lookId;
    });
    rememberResultUrl('AS1', 'https://cdn.example/a.png', Date.now() + 60_000);
    const svc = getSvc();
    expect(svc.start(created.id, lookId).status).toBe('pending');
    await flush();
    expect(calls).toEqual(['CreateAssetGroup', 'CreateAsset']);
    expect(open.db.sqlite.prepare('SELECT status, external_id FROM identity').get()).toEqual({ status: 'processing', external_id: 'a1' });
    expect(() => svc.start('missing', lookId)).toThrow(/No film is open/);
  });

  it('stats count poll errors with URLs scrubbed from the last error', async () => {
    const { projects, svc: getSvc } = await boot();
    const created = projects.create({ name: 'S', root: join(dir, 'projects') });
    const open = projects.open(created.id);
    open.tx((tx) => {
      const c = createSubjectWithDefaultLook(tx, { now: 1, emit: (i) => open.events.emit(i) }, { kind: 'character', name: 'Ali', fields: userFields({}) });
      tx.sqlite.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES ('AS1','image','sheet','sheets/a.png','ready','generated',1)").run();
      tx.sqlite
        .prepare("INSERT INTO identity (id, look_id, provider, kind, external_id, external_group_id, status, source_asset_id, created_at, updated_at) VALUES ('I1', ?, 'byteplus', 'byteplus_asset', 'a1', 'g1', 'processing', 'AS1', 1, 1)")
        .run(c.lookId);
    });
    failGet = 'upstream https://secret.example/path?sig=1 failed';
    projects.close(created.id);
    timerQueue = [];
    projects.open(created.id);
    timerQueue.filter((t) => t.ms === 0).forEach((t) => t.cb());
    await flush();
    const stats = getSvc().stats();
    expect(stats.errors).toBe(1);
    expect(stats.lastError).toBe('poll: upstream <url> failed');
  });

  it('on project open resumes a processing identity (poll timer armed), on close clears it', async () => {
    const { projects } = await boot();
    const created = projects.create({ name: 'R', root: join(dir, 'projects') });
    const open = projects.open(created.id);
    open.tx((tx) => {
      const c = createSubjectWithDefaultLook(tx, { now: 1, emit: (i) => open.events.emit(i) }, { kind: 'character', name: 'Ali', fields: userFields({}) });
      tx.sqlite.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES ('AS1','image','sheet','sheets/a.png','ready','generated',1)").run();
      tx.sqlite
        .prepare("INSERT INTO identity (id, look_id, provider, kind, external_id, external_group_id, status, source_asset_id, created_at, updated_at) VALUES ('I1', ?, 'byteplus', 'byteplus_asset', 'a1', 'g1', 'processing', 'AS1', 1, 1)")
        .run(c.lookId);
    });
    projects.close(created.id); // as after an engine restart: the row is already processing on disk
    timerQueue = [];
    const reopened = projects.open(created.id);
    expect(timerQueue.some((t) => t.ms === 0)).toBe(true); // resume poll armed by onOpened
    status = 'Active';
    timerQueue.filter((t) => t.ms === 0).forEach((t) => t.cb());
    await flush();
    expect(calls).toEqual(['GetAsset']);
    expect(reopened.db.sqlite.prepare('SELECT status FROM identity').get()).toEqual({ status: 'active' });
    // processing again -> a timer is armed; closing the project clears it
    reopened.db.sqlite.prepare("UPDATE identity SET status = 'processing'").run();
    status = 'Processing';
    projects.close(created.id);
    projects.open(created.id);
    const armed = timerQueue.filter((t) => t.ms === 0);
    expect(armed.length).toBeGreaterThan(0);
    const before = timerQueue.length;
    projects.close(created.id);
    expect(timerQueue.length).toBeLessThan(before);
  });
});
