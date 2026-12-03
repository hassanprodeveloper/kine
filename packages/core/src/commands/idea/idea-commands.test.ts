// idea.update / idea.expand / idea.skip / script.generate (V14-T05): fake backend only; no live Claude call.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
import { step as expandStep } from '../../llm/steps/idea-expand';
import { step as writeStep } from '../../llm/steps/script-write';
import { contributor } from '../../queries/project-snapshot/idea';
import { resolveSkills } from '../../skills/resolve';
import { readProjectSelection } from '../../skills/selection';
import type { SkillRow } from '../../skills/store';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-idea-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});


const skillRows = [
  { name: 'a', instructions: 'BODY A', enabled: true },
  { name: 'b', instructions: 'BODY B', enabled: true },
] as unknown as SkillRow[];

const expandOut = { logline: 'A baker fights a flood.', synopsis: 'She saves the shop and loses the oven.', acts: [{ name: 'Rise', summary: 'Rain starts.' }, { name: 'Fall', summary: 'Water rises.' }] };

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let n = 0;
  const outputs: unknown[] = [];
  const backend = createFakeBackend({ script: Array.from({ length: 6 }, () => ({ kind: 'ok', get output() { return outputs[n++]; } }) as never) });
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
  const created = ((await call('project.create', { name: 'I' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open: OpenProject = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  return { open, sql: open.db.sqlite, backend, outputs, call: (t: string, p: unknown) => call(t, p, stream) };
}
const data = (r: Result) => (r as Extract<Result, { ok: true }>).data as Record<string, string>;

describe('steps', () => {
  it('are discovered; outputs are zod-checked', () => {
    expect(discoverSteps().get('idea.expand')).toBe(expandStep);
    expect(discoverSteps().get('script.write')).toBe(writeStep);
    expect(expandStep.output.safeParse(expandOut).success).toBe(true);
    expect(expandStep.output.safeParse({ logline: 'x' }).success).toBe(false);
    expect(writeStep.output.safeParse({ title: 'T', markdown: '' }).success).toBe(false);
  });
});

describe('idea commands', () => {
  it('idea.update creates the node first, then the row; a second call edits it', async () => {
    const rig = await boot();
    const r = data(await rig.call('idea.update', { premise: { premise: 'A baker and a flood', genre: 'drama', targetLengthMin: 5 } }));
    expect(rig.sql.prepare("SELECT type, state FROM node WHERE id = ?").get(r['nodeId'])).toEqual({ type: 'idea', state: 'ready' });
    expect(rig.sql.prepare('SELECT premise, genre, target_length_min AS t, logline FROM idea').get()).toEqual({ premise: 'A baker and a flood', genre: 'drama', t: 5, logline: null });
    await rig.call('idea.update', { ideaId: r['ideaId'], premise: { tone: 'warm' } });
    expect(rig.sql.prepare('SELECT premise, tone FROM idea').all()).toEqual([{ premise: 'A baker and a flood', tone: 'warm' }]);
    expect(rig.sql.prepare("SELECT COUNT(*) AS n FROM event WHERE type = 'idea.upserted'").get()).toEqual({ n: 2 });
    expect(contributor.read(rig.open.db)).toHaveLength(1);
  });

  it('idea.expand stores the validated output and passes the picked skills to the step input and the run', async () => {
    const rig = await boot();
    const r = data(await rig.call('idea.update', { premise: { premise: 'A baker and a flood' } }));
    rig.outputs.push(expandOut);
    const res = await rig.call('idea.expand', { ideaId: r['ideaId'], skills: ['b', 'a'] });
    expect(res.ok).toBe(true);
    expect(rig.sql.prepare('SELECT logline, synopsis, acts_json FROM idea').get()).toEqual({ logline: expandOut.logline, synopsis: expandOut.synopsis, acts_json: JSON.stringify(expandOut.acts) });
    expect(rig.backend.calls[0]!.req!.skills).toEqual([{ name: 'b', body: 'BODY B' }, { name: 'a', body: 'BODY A' }]);
    expect(rig.backend.calls[0]!.req!.user).toContain('Skills picked: b, a');
    expect(rig.sql.prepare('SELECT state FROM node WHERE id = ?').get(r['nodeId'])).toEqual({ state: 'ready' });
  });

  it('idea.expand with invalid model output stores nothing; an empty premise is refused', async () => {
    const rig = await boot();
    const r = data(await rig.call('idea.update', { premise: {} }));
    expect((await rig.call('idea.expand', { ideaId: r['ideaId'] })).ok).toBe(false);
    await rig.call('idea.update', { ideaId: r['ideaId'], premise: { premise: 'x' } });
    rig.outputs.push({ logline: 'only' });
    expect((await rig.call('idea.expand', { ideaId: r['ideaId'] })).ok).toBe(false);
    expect(rig.sql.prepare('SELECT logline FROM idea').get()).toEqual({ logline: null });
  });

  it('script.generate adds a new generated version each run and never overwrites the current text', async () => {
    const rig = await boot();
    const r = data(await rig.call('idea.update', { premise: { premise: 'A baker and a flood' } }));
    const pasted = data(await rig.call('script.paste', { text: 'MY OWN SCRIPT' }));
    rig.outputs.push({ title: 'T', markdown: 'INT. SHOP - DAY\nRain.' }, { title: 'T2', markdown: 'INT. SHOP - NIGHT\nMore rain.' });
    const a = data(await rig.call('script.generate', { ideaId: r['ideaId'], skills: ['a'] }));
    const b = data(await rig.call('script.generate', { ideaId: r['ideaId'] }));
    expect(new Set([pasted['versionId'], a['versionId'], b['versionId']]).size).toBe(3);
    expect(rig.sql.prepare('SELECT version, source, rel_path AS p FROM script_version ORDER BY version').all().map((x) => (x as { source: string }).source)).toEqual(['pasted', 'generated', 'generated']);
    expect(readFileSync(join(rig.open.root, 'script/v001.md'), 'utf8')).toBe('MY OWN SCRIPT');
    expect(readFileSync(join(rig.open.root, 'script/v003.md'), 'utf8')).toContain('More rain.');
    expect(rig.sql.prepare('SELECT llm_run_id IS NOT NULL AS has FROM script_version WHERE id = ?').get(a['versionId'])).toEqual({ has: 1 });
    expect(rig.backend.calls[0]!.req!.skills).toEqual([{ name: 'a', body: 'BODY A' }]);
    expect(rig.backend.calls[0]!.req!.user).toContain('A baker and a flood');
  });

  it('idea.skip leaves the Script node ready with no version (paste mode)', async () => {
    const rig = await boot();
    const s = data(await rig.call('idea.skip', {}));
    expect(rig.sql.prepare('SELECT type, state FROM node WHERE id = ?').get(s['scriptNodeId'])).toEqual({ type: 'script', state: 'ready' });
    expect(rig.sql.prepare('SELECT COUNT(*) AS n FROM script_version').get()).toEqual({ n: 0 });
    expect(rig.sql.prepare('SELECT COUNT(*) AS n FROM idea').get()).toEqual({ n: 0 });
  });
});
