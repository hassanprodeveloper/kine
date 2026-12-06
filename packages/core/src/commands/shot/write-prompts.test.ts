// take.analyzeIssue (S20-T04, DL-99 (2)): fake backend; an image take attaches the image, a video take 6 frames; the output is
// stored as issue rows (first replaces the reported row, the rest are added, all source `user`).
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
import { writeGuide } from '../../film/guide';
import { minimalShotSpec } from './create';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

const SC = '01JZZZZZZZZZZZZZZZZZZZZZ01';
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-analyze-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot(script: NonNullable<NonNullable<Parameters<typeof createFakeBackend>[0]>['script']>) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script });
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const runnerModule = defineModule({
    id: 'llm-runner',
    dependsOn: ['project'],
    init(ctx) {
      const runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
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
  const stream0 = 'app';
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
  const created = ((await call('project.create', { name: 'R' }, stream0)) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, stream0);
  const open: OpenProject = projects.current(created.id)!;
  const sql = open.db.sqlite;
  writeGuide(open, '# Film guide\n\n## Visual style\n\nBlack-and-white noir.', 'user', 1);
  sql.exec(`
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:${SC}','shots:${SC}','ready','none',1,1);
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n2','shots','scene:s2','shots:s2','ready','none',1,1);
    INSERT INTO scene (id,order_key,folder_name,summary) VALUES ('${SC}','a','S01_roof','Ana waits.');
    INSERT INTO scene (id,order_key,folder_name) VALUES ('s2','b','S02_other');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,settings_json,spec_json,prompt_override) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ11','${SC}','a','SH01',4,'{}','{}','Ana on the roof.');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,settings_json,spec_json,prompt_override) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ12','${SC}','b','SH02',3,'{}','{}','Close on Ana.');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,settings_json,spec_json,prompt_override) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ13','s2','a','SH01',5,'{}','{}','Elsewhere.');
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1');
  `);
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), sql, backend };
}
const spec = (action: string) => ({ ...minimalShotSpec(action, 99), shotSize: 'MS', lighting: 'dusk' });
const good = { shots: [{ shotId: '01JZZZZZZZZZZZZZZZZZZZZZ11', spec: spec('Ana looks out.') }, { shotId: '01JZZZZZZZZZZZZZZZZZZZZZ12', spec: spec('Ana turns.') }] };

describe('shot.writePrompts', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('shot.writePrompts')?.stream).toBe('project');
  });

  it('writes one spec per shot of the scene, keeps duration and prompt_override, leaves other scenes alone', async () => {
    const r = await boot([{ kind: 'ok', output: good }]);
    const res = await r.call('shot.writePrompts', { sceneId: SC });
    expect(res).toMatchObject({ ok: true });
    expect((res as Extract<Result, { ok: true }>).data).toEqual({ shotIds: ['01JZZZZZZZZZZZZZZZZZZZZZ11', '01JZZZZZZZZZZZZZZZZZZZZZ12'] });
    const row = (id: string) => r.sql.prepare('SELECT spec_json AS s, prompt_override AS p FROM shot WHERE id = ?').get(id) as { s: string; p: string };
    expect(JSON.parse(row('01JZZZZZZZZZZZZZZZZZZZZZ11').s)).toMatchObject({ subjectAction: 'Ana looks out.', shotSize: 'MS', lighting: 'dusk', durationSec: 4 });
    expect(JSON.parse(row('01JZZZZZZZZZZZZZZZZZZZZZ12').s)).toMatchObject({ durationSec: 3 });
    expect(row('01JZZZZZZZZZZZZZZZZZZZZZ11').p).toBe('Ana on the roof.');
    expect(row('01JZZZZZZZZZZZZZZZZZZZZZ13').s).toBe('{}');
    expect(r.backend.calls[0]!.req!.user).not.toContain('Elsewhere.');
  });

  it('mirrors the spec to a one-cut shot and leaves a two-cut shot alone (V7-T13)', async () => {
    const r = await boot([{ kind: 'ok', output: good }]);
    const two = [1, 2].map((o) => r.sql.prepare('INSERT INTO shot_cut (id, shot_id, ord, start_sec, end_sec, action, refs_json) VALUES (?,?,?,?,?,?,?)').run(`x${o}`, '01JZZZZZZZZZZZZZZZZZZZZZ12', o, o - 1, o, `c${o}`, '[]'));
    expect(two).toHaveLength(2);
    await r.call('shot.writePrompts', { sceneId: SC });
    const cuts = (id: string) => r.sql.prepare('SELECT ord, action, framing FROM shot_cut WHERE shot_id = ? ORDER BY ord').all(id);
    expect(cuts('01JZZZZZZZZZZZZZZZZZZZZZ11')).toEqual([{ ord: 1, action: 'Ana looks out.', framing: 'MS' }]);
    expect(cuts('01JZZZZZZZZZZZZZZZZZZZZZ12')).toEqual([{ ord: 1, action: 'c1', framing: null }, { ord: 2, action: 'c2', framing: null }]);
  });

  it('an unavailable backend fails and writes nothing', async () => {
    const r = await boot([]);
    const res = await r.call('shot.writePrompts', { sceneId: SC });
    expect(res.ok).toBe(false);
    expect((r.sql.prepare("SELECT spec_json AS s FROM shot WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZ11'").get() as { s: string }).s).toBe('{}');
  });

  describe('shotIds (DL-131 (1))', () => {
    const A = '01JZZZZZZZZZZZZZZZZZZZZZ11', B = '01JZZZZZZZZZZZZZZZZZZZZZ12', C = '01JZZZZZZZZZZZZZZZZZZZZZ14', F = '01JZZZZZZZZZZZZZZZZZZZZZ13';
    const addC = (r: Awaited<ReturnType<typeof boot>>) =>
      r.sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?)").run(C, SC, 'c', 'SH03', 2, '{}', '{}', 'Ana leaves.');
    const specOf = (r: Awaited<ReturnType<typeof boot>>, id: string) => (r.sql.prepare('SELECT spec_json AS s FROM shot WHERE id = ?').get(id) as { s: string }).s;
    const onlyB = { shots: [{ shotId: B, spec: spec('Ana turns.') }] };

    it('writes only the listed shot, keeps its scene position and sends the others as context', async () => {
      const r = await boot([{ kind: 'ok', output: onlyB }]);
      addC(r);
      const res = await r.call('shot.writePrompts', { sceneId: SC, shotIds: [B] });
      expect((res as Extract<Result, { ok: true }>).data).toEqual({ shotIds: [B] });
      expect(JSON.parse(specOf(r, B))).toMatchObject({ subjectAction: 'Ana turns.', durationSec: 3 });
      expect(specOf(r, A)).toBe('{}');
      expect(specOf(r, C)).toBe('{}');
      const user = r.backend.calls[0]!.req!.user;
      expect(user).toContain(`- ${B} (shot 2, 3 s)`);
      expect(user).toContain('Other shots (do not write)');
      expect(user).toContain(`- ${A} (shot 1, 4 s): Ana on the roof.`);
      expect(user).toContain(`- ${C} (shot 3, 2 s): Ana leaves.`);
    });

    it('refuses an unknown, foreign-scene or duplicate id', async () => {
      const r = await boot([{ kind: 'ok', output: onlyB }]);
      for (const ids of [['01JZZZZZZZZZZZZZZZZZZZZZ99'], [F], [B, B]]) {
        const res = await r.call('shot.writePrompts', { sceneId: SC, shotIds: ids });
        expect(res).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
      }
      expect(r.backend.calls).toHaveLength(0);
    });

    it('an empty shotIds array is a schema error', async () => {
      const r = await boot([]);
      expect((await r.call('shot.writePrompts', { sceneId: SC, shotIds: [] })).ok).toBe(false);
    });

    it('one-cut sync writes cut 1 of the written shot only', async () => {
      const r = await boot([{ kind: 'ok', output: onlyB }]);
      for (const sh of [A, B]) r.sql.prepare('INSERT INTO shot_cut (id, shot_id, ord, start_sec, end_sec, action, refs_json) VALUES (?,?,?,?,?,?,?)').run(`c-${sh}`, sh, 1, 0, 1, 'old', '[]');
      await r.call('shot.writePrompts', { sceneId: SC, shotIds: [B] });
      const act = (id: string) => (r.sql.prepare('SELECT action FROM shot_cut WHERE shot_id = ?').get(id) as { action: string }).action;
      expect(act(B)).toBe('Ana turns.');
      expect(act(A)).toBe('old');
    });
  });
});
