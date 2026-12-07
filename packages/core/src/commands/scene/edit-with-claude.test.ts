// scene.editWithClaude / scene.undoEdit (S4-T05, W18/R2): the edit applies and names the changed fields, Undo restores
// exactly, an approved scene is refused `locked`, and no generation starts.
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
import { createFakeBackend } from '../../llm/backends/fake';
import { createStepRunner } from '../../llm/runner';
import { discoverSteps } from '../../llm/steps/registry';
import { step } from '../../llm/steps/scene-edit';
import { resolveSkills } from '../../skills/resolve';
import { readProjectSelection, writeProjectSelection } from '../../skills/selection';
import type { SkillRow } from '../../skills/store';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { upsertStage } from '../../stages/repo';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sceneedit-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const skillRows = [
  { name: 'a', instructions: 'BODY A', enabled: true },
  { name: 'b', instructions: 'BODY B', enabled: true },
  { name: 'c', instructions: 'BODY C', enabled: false },
] as unknown as SkillRow[];

type Ids = { ali: { subjectId: string; lookId: string }; bo: { subjectId: string; lookId: string }; dock: { subjectId: string; lookId: string } };
async function boot(output: (ids: Ids) => Record<string, unknown>) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let outputNow: Record<string, unknown> = {};
  const backend = createFakeBackend({ script: [{ kind: 'ok', get output() { return outputNow; } } as never] });
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const runnerModule = defineModule({
    id: 'llm-runner',
    dependsOn: ['project'],
    init(ctx) {
      const runner = createStepRunner({
        backend: () => backend,
        steps: discoverSteps(),
        clock: ctx.host.clock,
        timers: ctx.host.timers,
        skills: (project, target, stepId) => resolveSkills(skillRows, readProjectSelection(project.db, target, stepId)),
      });
      runner.attach(ctx.get('projects'));
      ctx.provide('llmRunner', runner);
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe, runnerModule],
  });
  engines.push(engine);
  const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 500; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('project.create', { name: 'E' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open: OpenProject = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  const sql = open.db.sqlite;
  const ali = ((await call('subject.create', { kind: 'character', name: 'Ali' }, stream)) as Extract<Result, { ok: true }>).data as { subjectId: string; lookId: string };
  const bo = ((await call('subject.create', { kind: 'character', name: 'Bo' }, stream)) as Extract<Result, { ok: true }>).data as { subjectId: string; lookId: string };
  const dock = ((await call('subject.create', { kind: 'location', name: 'Dock' }, stream)) as Extract<Result, { ok: true }>).data as { subjectId: string; lookId: string };
  const scene = ((await call('scene.create', { slugline: 'INT. ROOM', summary: 'Ali waits.' }, stream)) as Extract<Result, { ok: true }>).data as { id: string };
  sql.prepare("INSERT INTO node (id, type, canvas, idem_key, state, approval, created_at, updated_at, x, y) VALUES ('n-scenes','scenes','root','scenes:sv1','ready','approved',1,1,0,0)").run();
  sql.prepare('INSERT INTO scene_subject (scene_id, subject_id) VALUES (?,?)').run(scene.id, ali.subjectId);
  outputNow = output({ ali, bo, dock });
  return { open, call: (t: string, p: unknown) => call(t, p, stream), sql, backend, ali, bo, dock, scene };
}

describe('scene.edit step', () => {
  it('is discovered and rejects a look of another subject or a non-location', () => {
    expect(discoverSteps().get('scene.edit')).toBe(step);
    const input = {
      nodeId: 'n', sceneId: 's', request: 'x',
      scene: { slugline: null, summary: null, location: null, characters: [] },
      subjects: [
        { subjectId: 'a', name: 'A', kind: 'character' as const, looks: [{ lookId: 'la', name: 'default' }] },
        { subjectId: 'l', name: 'L', kind: 'location' as const, looks: [] },
      ],
    };
    expect(step.postValidate!({ reply: 'r', characters: [{ subjectId: 'a', lookId: 'la' }], locationSubjectId: 'l' }, input)).toEqual([]);
    expect(step.postValidate!({ reply: 'r', characters: [{ subjectId: 'a', lookId: 'zz' }] }, input)).toHaveLength(1);
    expect(step.postValidate!({ reply: 'r', locationSubjectId: 'a' }, input)).toHaveLength(1);
  });
});

describe('scene.edit skills (SK1)', () => {
  const edit = { reply: 'ok', slugline: 'EXT. DOCK' };
  it('passes the scene\'s saved selection in list order, dropping a disabled skill', async () => {
    const rig = await boot(() => edit);
    writeProjectSelection(rig.open.db, rig.scene.id, 'scene.edit', ['b', 'c', 'a']);
    await rig.call('scene.editWithClaude', { sceneId: rig.scene.id, request: 'x' });
    expect(rig.backend.calls[0]!.req!.skills).toEqual([{ name: 'b', body: 'BODY B' }, { name: 'a', body: 'BODY A' }]);
  });
  it('with no selection the request has no skills', async () => {
    const rig = await boot(() => edit);
    await rig.call('scene.editWithClaude', { sceneId: rig.scene.id, request: 'x' });
    expect(rig.backend.calls[0]!.req).not.toHaveProperty('skills');
  });
});

describe('scene.editWithClaude / scene.undoEdit', () => {
  it('applies the edit, reports changed fields, and Undo restores exactly; no generation starts', async () => {
    const rig = await boot((i) => ({
      reply: 'Moved to the dock.',
      summary: 'Ali waits with Bo.',
      locationSubjectId: i.dock.subjectId,
      characters: [{ subjectId: i.ali.subjectId, lookId: i.ali.lookId }, { subjectId: i.bo.subjectId, lookId: null }],
    }));
    const before = JSON.stringify(rig.sql.prepare('SELECT * FROM scene WHERE id = ?').get(rig.scene.id)) + JSON.stringify(rig.sql.prepare('SELECT * FROM scene_subject ORDER BY subject_id').all());
    const res = await rig.call('scene.editWithClaude', { sceneId: rig.scene.id, request: 'Put it on the dock with Bo' });
    expect(res.ok).toBe(true);
    const data = (res as Extract<Result, { ok: true }>).data as { editId: string; reply: string; changed: string[] };
    expect(data.reply).toBe('Moved to the dock.');
    expect(data.changed).toEqual(['summary', 'location', 'characters', 'looks']);
    const row = rig.sql.prepare('SELECT summary, location_subject_id AS loc FROM scene WHERE id = ?').get(rig.scene.id) as { summary: string; loc: string };
    expect(row).toEqual({ summary: 'Ali waits with Bo.', loc: rig.dock.subjectId });
    expect((rig.sql.prepare('SELECT COUNT(*) AS n FROM scene_subject WHERE scene_id = ?').get(rig.scene.id) as { n: number }).n).toBe(2);
    expect(rig.backend.calls[0]!.req!.user).toContain('Put it on the dock with Bo');
    expect(rig.sql.prepare("SELECT step, status FROM llm_run WHERE step = 'scene.edit'").all()).toEqual([{ step: 'scene.edit', status: 'succeeded' }]);
    expect((rig.sql.prepare('SELECT COUNT(*) AS n FROM job').get() as { n: number }).n).toBe(0);
    expect((rig.sql.prepare('SELECT COUNT(*) AS n FROM attempt').get() as { n: number }).n).toBe(0);

    const undo = await rig.call('scene.undoEdit', { sceneId: rig.scene.id, editId: data.editId });
    expect(undo.ok).toBe(true);
    expect(((undo as Extract<Result, { ok: true }>).data as { restored: string[] }).restored).toEqual(['summary', 'location', 'characters', 'looks']);
    const after = JSON.stringify(rig.sql.prepare('SELECT * FROM scene WHERE id = ?').get(rig.scene.id)) + JSON.stringify(rig.sql.prepare('SELECT * FROM scene_subject ORDER BY subject_id').all());
    expect(after).toBe(before);
    const again = await rig.call('scene.undoEdit', { sceneId: rig.scene.id, editId: data.editId });
    expect(again.ok).toBe(false);
  });

  it('is refused locked on an approved scene, before Claude is called, and Undo too', async () => {
    const rig = await boot(() => ({ reply: 'ok', slugline: 'EXT. DOCK' }));
    const edit = (await rig.call('scene.editWithClaude', { sceneId: rig.scene.id, request: 'rename' })) as Extract<Result, { ok: true }>;
    const editId = (edit.data as { editId: string }).editId;
    rig.sql.prepare('UPDATE scene SET approved_at = 9 WHERE id = ?').run(rig.scene.id);
    const calls = rig.backend.calls.length;
    const r = await rig.call('scene.editWithClaude', { sceneId: rig.scene.id, request: 'again' });
    expect(r.ok === false && r.error.code).toBe('locked');
    expect(rig.backend.calls.length).toBe(calls);
    const u = await rig.call('scene.undoEdit', { sceneId: rig.scene.id, editId });
    expect(u.ok === false && u.error.code).toBe('locked');
    expect((rig.sql.prepare('SELECT slugline FROM scene WHERE id = ?').get(rig.scene.id) as { slugline: string }).slugline).toBe('EXT. DOCK');
  });

  it('marks the scene\'s shots with results needs_review on edit and on undo (B-M4)', async () => {
    const rig = await boot(() => ({ reply: 'ok', summary: 'Ali waits alone.' }));
    rig.sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h1', rig.scene.id, 'a', 'h1', '{}');
    const stage = (): unknown => rig.sql.prepare("SELECT status FROM stage_record WHERE subject_id = 'h1'").get();
    const confirm = (): void => void upsertStage(rig.open.db.orm, { projectId: rig.open.id, subjectType: 'shot', subjectId: 'h1', stage: 'shot', status: 'confirmed', now: 1 });
    confirm();
    const edit = (await rig.call('scene.editWithClaude', { sceneId: rig.scene.id, request: 'shorter' })) as Extract<Result, { ok: true }>;
    expect(stage()).toEqual({ status: 'needs_review' });
    confirm();
    await rig.call('scene.undoEdit', { sceneId: rig.scene.id, editId: (edit.data as { editId: string }).editId });
    expect(stage()).toEqual({ status: 'needs_review' });
  });
});
