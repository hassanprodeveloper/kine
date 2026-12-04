// `script.approved` trigger failure path (B-H2): a preparation that throws leaves the scenes node `failed` with the reason.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { command as approve } from '../../commands/script/approve';
import { saveScriptVersion } from '../../commands/script/paste';
import type { HandlerCtx } from '../../commands/define';
import { StreamHub } from '../../events/stream-hub';
import type { Paths } from '../../host/ports';
import type { EngineContext } from '../../modules';
import { hook as scriptNode } from '../../project/hooks/script-node';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { createFakeBackend } from '../backends/fake';
import { createStepRunner } from '../runner';
import { buildStepRegistry } from '../steps/registry';
import { step } from '../steps/script-extract';
import { attachScriptApproved, type ScriptApprovedListener } from './script-approved.module';

const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let listener: ScriptApprovedListener;
const now = 9_000_000;
const noTimers = { setTimeout: () => ({}), clearTimeout: () => undefined };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-sa-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => now },
    timers: noTimers,
    hub: new StreamHub({ timers: noTimers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [scriptNode],
  });
});
afterEach(() => {
  listener?.detach();
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('script.approved trigger: preparation throws (B-H2)', () => {
  it('sets the scenes node failed with the KineError and one node.upserted; onError is reached', async () => {
    const errors: unknown[] = [];
    const runner = createStepRunner({
      backend: () => createFakeBackend({ script: [] }),
      steps: buildStepRegistry({ './script-extract.ts': { step } }),
      clock: { now: () => now },
      timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
    });
    listener = attachScriptApproved({ projects: svc, runner, now: () => now, onError: (e) => void errors.push(e) });
    project = svc.open(svc.create({ name: 'SA', root: join(dir, 'projects') }).id);
    const ctx = (): HandlerCtx => ({ client: { id: 'c', permissions: [] }, now, projectId: project.id, engine: { get: () => svc } as unknown as EngineContext });
    const { versionId } = saveScriptVersion(ctx(), 'INT. ROOM - DAY\nMara.\n', 'pasted');
    const rel = (project.db.sqlite.prepare('SELECT rel_path AS p FROM script_version WHERE id = ?').get(versionId) as { p: string }).p;
    rmSync(join(project.root, rel));
    const upserts: { entityId: string; data: Record<string, unknown> }[] = [];
    project.events.on('node.upserted', (e) => void upserts.push({ entityId: e.entityId, data: e.data as Record<string, unknown> }));
    const { scenesNodeId } = approve.handle(ctx(), { versionId }) as { scenesNodeId: string };
    await listener.idle();
    const row = project.db.sqlite.prepare('SELECT state, state_reason_json AS r FROM node WHERE id = ?').get(scenesNodeId) as { state: string; r: string };
    expect(row.state).toBe('failed');
    expect(JSON.parse(row.r)).toMatchObject({ code: 'internal', message: 'The approved script file is missing or unreadable', retryable: false, at: now });
    expect(upserts.filter((u) => u.entityId === scenesNodeId && u.data['state'] === 'failed')).toHaveLength(1);
    expect(upserts.find((u) => u.data['state'] === 'failed')!.data).toMatchObject({ state_reason: { code: 'internal' }, updated_at: now });
    expect(errors).toHaveLength(1);
  });
});
