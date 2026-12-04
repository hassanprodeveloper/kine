// PL-51 / V14-T17: the runner reads app-wide lessons only when the film opted in (`settings.lessons.useAppLessons`).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as z from 'zod';
import { openAppDb, type AppDb } from '../app/db';
import { ensureNode } from '../domain/node';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { createFakeBackend } from './backends/fake';
import { createStepRunner } from './runner';
import type { AnyStep } from './steps/define';
import { buildStepRegistry, discoverSteps } from './steps/registry';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const MODEL = 'model-m';
const APP_TEXT = 'APP-LESSON-TEXT';
let dir: string;
let appDb: AppDb;
let svc: ProjectService;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-applessons-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => 9_000_000 },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

function setOptIn(p: OpenProject, value: boolean | undefined): void {
  const settings = value === undefined ? {} : { lessons: { useAppLessons: value } };
  p.db.sqlite.prepare('UPDATE project SET settings_json = ?').run(JSON.stringify(settings));
}

function addFilmLessons(p: OpenProject, n: number): void {
  for (let i = 0; i < n; i++) {
    p.db.sqlite.prepare("INSERT INTO lesson (id, text, status, scope_kind, evidence_count, updated_at) VALUES (?,?,'approved','film',1,?)").run(`film-${i}`, `FILM-LESSON-${i}`, 100 + i);
  }
}

async function run(p: OpenProject): Promise<{ user: string; recorded: string[]; appCalls: ReturnType<typeof vi.fn> }> {
  const appCalls = vi.fn((modelId: string) => modelId === MODEL ? [{ id: 'app-1', text: APP_TEXT }] : []);
  const backend = createFakeBackend({ script: [] });
  const real = discoverSteps().list().find((s) => s.id === 'take.revise')!;
  const probe = { ...real, input: z.any(), output: z.any(), buildContext: () => ({ user: 'STEP-CONTEXT' }), requires: {}, postValidate: undefined, onSuccess: undefined } as unknown as AnyStep;
  const runner = createStepRunner({
    backend: () => backend,
    steps: buildStepRegistry({ './0.ts': { step: probe } }),
    clock: { now: () => 9_000_000 },
    timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
    appLessons: appCalls,
  });
  backend.push({ kind: 'ok', output: {} });
  const nodeId = p.tx((tx) => ensureNode(tx, { now: 9_000_000, emit: (i) => p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: 'x', x: 0, y: 0 }).nodeId);
  await runner.runStep(
    { project: p },
    { stepId: 'take.revise', nodeId, input: {}, lessons: { filmId: 'f', subjectIds: [], lookIds: [], modelId: MODEL, cardKind: 'shot' } },
  );
  const user = backend.calls[backend.calls.length - 1]?.req?.user ?? '';
  const row = p.db.sqlite.prepare('SELECT lessons_json AS l FROM llm_run').get() as { l: string };
  return { user, recorded: JSON.parse(row.l) as string[], appCalls };
}

describe('runner app lessons opt-in (PL-51)', () => {
  it.each([undefined, false])('leaves app lessons out and unread when useAppLessons is %s', async (v) => {
    const p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
    setOptIn(p, v);
    addFilmLessons(p, 1);
    const r = await run(p);
    expect(r.appCalls).not.toHaveBeenCalled();
    expect(r.recorded).toEqual(['film-0']);
    expect(r.user).toContain('FILM-LESSON-0');
    expect(r.user).not.toContain(APP_TEXT);
  });

  it('includes the app lesson when useAppLessons is true', async () => {
    const p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
    setOptIn(p, true);
    const r = await run(p);
    expect(r.appCalls).toHaveBeenCalledWith(MODEL);
    expect(r.recorded).toEqual(['app-1']);
    expect(r.user).toContain(APP_TEXT);
  });

  it('still respects the cap of 5 with enough film lessons', async () => {
    const p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
    setOptIn(p, true);
    addFilmLessons(p, 6);
    const r = await run(p);
    expect(r.recorded).toHaveLength(5);
  });
});
