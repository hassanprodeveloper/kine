// script.extract + its `script.approved` trigger (Task 1.22): FakeBackend first, then the real claude-cli backend
// against the fake `claude` executable (Q-1-49).
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as z from 'zod';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScriptExtractOutputSchema, type ScriptExtractOutput } from '@kine/schema';
import { openAppDb, type AppDb } from '../../app/db';
import { command as approve } from '../../commands/script/approve';
import { saveScriptVersion } from '../../commands/script/paste';
import type { HandlerCtx } from '../../commands/define';
import { StreamHub } from '../../events/stream-hub';
import { NodeProcessRunner } from '../../host/node-process';
import type { Paths, Timers } from '../../host/ports';
import type { EngineContext } from '../../modules';
import { hook as scriptNode } from '../../project/hooks/script-node';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { createFakeBackend, fakeError, type FakeBackend } from '../backends/fake';
import { createClaudeCliBackend } from '../backends/claude-cli';
import type { LlmBackend } from '../backend';
import { createStepRunner, type StepRunner } from '../runner';
import { outputJsonSchema } from './define';
import { buildStepRegistry, discoverSteps } from './registry';
import { writeTreatment } from '../../treatment/store';
import { storedTreatmentSummary } from '../../treatment/summary';
import { persistExtraction, sceneFolderName, step } from './script-extract';
import { starter as scenesWork } from '../../node-work/scenes';
import { attachScriptApproved, type ScriptApprovedListener } from '../triggers/script-approved.module';

const migrations = resolve(__dirname, '../../../../../migrations');
const FAKE = fileURLToPath(new URL('../../../../../tooling/fake-claude/claude', import.meta.url));
const SAMPLE = fileURLToPath(new URL('../../../../../spikes/cli/fixtures/extract/sample-005min-run1.output.json', import.meta.url));
const timers: Timers = { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) };

let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let listener: ScriptApprovedListener;
let now: number;
let errors: unknown[];

const scene = (n: number, over: Partial<ScriptExtractOutput['scenes'][number]> = {}): ScriptExtractOutput['scenes'][number] => ({
  number: n,
  slugline: `INT. ROOM ${n} - DAY`,
  summary: `Scene ${n} happens.`,
  characters: ['MARA'],
  location: `ROOM ${n}`,
  estDurationSec: 30,
  dialogue: [{ speaker: 'MARA', text: `line ${n}`, parenthetical: null }],
  ...over,
});
const out = (scenes = [scene(1), scene(2), scene(3)]): ScriptExtractOutput => ({
  scenes,
  subjects: [{ kind: 'character', name: 'MARA', role: null, ageRange: '30s', look: null, personality: null, voiceDescription: null, firstSceneNumber: 1 }],
});

function boot(backend: () => LlmBackend): StepRunner {
  const runner = createStepRunner({ backend, steps: buildStepRegistry({ './script-extract.ts': { step } }), clock: { now: () => now }, timers });
  listener = attachScriptApproved({ projects: svc, runner, now: () => now, onError: (e) => void errors.push(e) });
  return runner;
}
// `boot` must run before `open()`: the listener hooks `onOpened`.

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-extract-'));
  now = 8_000_000;
  errors = [];
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => now },
    timers: { setTimeout: () => ({}), clearTimeout: () => undefined },
    hub: new StreamHub({ timers: { setTimeout: () => ({}), clearTimeout: () => undefined } }),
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

/** Open the project after the listener is attached (it hooks `onOpened`). */
function open(): void {
  project = svc.open(svc.create({ name: 'Extract', root: join(dir, 'projects') }).id);
}
const handlerCtx = (): HandlerCtx => ({ client: { id: 'c', permissions: [] }, now, projectId: project.id, engine: { get: () => svc } as unknown as EngineContext });
function approveScript(text = 'INT. ROOM 1 - DAY\nMara waits.\n'): { versionId: string; scenesNodeId: string; existing: boolean } {
  const { versionId } = saveScriptVersion(handlerCtx(), text, 'pasted');
  const r = approve.handle(handlerCtx(), { versionId }) as { scenesNodeId: string; existing: boolean };
  return { versionId, ...r };
}
const q = (sql: string, ...args: unknown[]) => project.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const nodeState = (id: string) => (q('SELECT state, state_reason_json AS r FROM node WHERE id = ?', id)[0] as { state: string; r: string | null });
const scenes = () => q('SELECT * FROM scene ORDER BY order_key');
const backendWith = (...script: Parameters<FakeBackend['push']>): FakeBackend => createFakeBackend({ script });

describe('script.extract step', () => {
  it('is discovered by the step registry, with the 08 §7 settings', () => {
    const s = discoverSteps().get('script.extract');
    expect(s).toMatchObject({ id: 'script.extract', effort: 'high', maxTurns: 3, timeoutMs: 300_000, requires: {} });
  });

  it('sends the script text only, with the never-invent instruction (08 §9, 08:294)', async () => {
    const ctx = await step.buildContext({ text: 'THE SCRIPT' }, { projectRoot: '/x' });
    expect(ctx).toEqual({ user: 'THE SCRIPT' });
    expect(step.instructions).toMatch(/never invent/i);
    expect(step.instructions).toMatch(/null/);
  });

  it('adds the treatment summary to the context only when a treatment exists (Q-V5-9)', async () => {
    const withIt = await step.buildContext({ text: 'THE SCRIPT', treatment: 'Treatment. Logline: L' }, { projectRoot: '/x' });
    expect(withIt.user).toContain('Logline: L');
    expect(withIt.user).toContain('THE SCRIPT');
    expect((await step.buildContext({ text: 'THE SCRIPT' }, { projectRoot: '/x' })).user).toBe('THE SCRIPT');
  });

  it('reads the stored treatment: logline, structure, arc and beats, within 2,000 characters', async () => {
    open();
    const st = (n: string) => ({ name: n, outline: 'o', reason: 'r' });
    writeTreatment(project, { structures: [st('Three acts'), st('b'), st('c')], chosenIndex: 0, chosenReason: 'x', logline: 'A door is found.', subject: 's', goal: 'g', openingQuestion: 'q', arc: { setup: 'S', turn: 'T', ending: 'E' }, endingAnswer: 'a', benchmark: null, shotList: [], beats: [{ kind: 'hook', atSec: 0, text: 'open'.repeat(70) }, { kind: 'ending', atSec: 9, text: 'end' }] }, 'user', now);
    const ctx = await step.buildContext({ text: 'THE SCRIPT' }, { projectRoot: project.root });
    expect(ctx.user).toContain('A door is found.');
    expect(ctx.user).toContain('Three acts');
    expect(ctx.user.indexOf('THE SCRIPT')).toBeLessThanOrEqual(2000 + 20);
    const st2 = (n: string) => ({ name: n, outline: 'o', reason: 'r' });
    writeTreatment(project, { structures: [st2('S'), st2('b'), st2('c')], chosenIndex: 0, chosenReason: 'x', logline: 'L', subject: 's', goal: 'g', openingQuestion: 'q', arc: { setup: 'S'.repeat(400), turn: 'T'.repeat(400), ending: 'E'.repeat(400) }, endingAnswer: 'a', benchmark: null, shotList: [], beats: Array.from({ length: 20 }, () => ({ kind: 'other' as const, atSec: 1, text: 'b'.repeat(250) })) }, 'user', now);
    const long = storedTreatmentSummary(project.root)!;
    expect(long.length).toBeLessThanOrEqual(2000);
    expect((await step.buildContext({ text: 'X' }, { projectRoot: project.root })).user.startsWith(long)).toBe(true);
  });

  it('JSON Schema from zod carries the step id title and the S2.4 style', () => {
    const js = outputJsonSchema(step) as { title: string; additionalProperties: boolean; required: string[] };
    expect(js.title).toBe('script.extract');
    expect(js.additionalProperties).toBe(false);
    expect(js.required).toEqual(['scenes', 'subjects']); // sequences stays optional
  });
});

describe('approve -> extraction (FakeBackend)', () => {
  it('fills the scenes node: N scenes in order with fixed folders, film.md v1 + history 001, node ready, dialogue rows', async () => {
    const backend = backendWith({ kind: 'ok', output: out() });
    boot(() => backend);
    open();
    const created: string[] = [];
    project.events.on('scene.upserted', (e) => void ('order_key' in e.data && created.push(e.entityId))); // the insert events; location patches follow
    const { scenesNodeId, versionId } = approveScript();
    expect(nodeState(scenesNodeId).state).toBe('preparing'); // node-first: persisted before any work
    await listener.idle();

    expect(errors).toEqual([]);
    expect(nodeState(scenesNodeId)).toEqual({ state: 'ready', r: null });
    const rows = scenes();
    expect(rows.map((r) => r.folder_name)).toEqual(['S001_room-1-day', 'S002_room-2-day', 'S003_room-3-day']);
    expect(rows.map((r) => r.slugline)).toEqual(['INT. ROOM 1 - DAY', 'INT. ROOM 2 - DAY', 'INT. ROOM 3 - DAY']);
    expect(rows.map((r) => r.est_duration_sec)).toEqual([30, 30, 30]);
    expect(rows.map((r) => r.script_version_id)).toEqual([versionId, versionId, versionId]); // S2-T05
    expect(rows.map((r) => r.order_key)).toEqual([...rows.map((r) => r.order_key as string)].sort());
    expect(rows.map((r) => r.text)).toEqual(['INT. ROOM 1 - DAY\nMara waits.', null, null]); // S2-T07: only scene 1's slugline is in the approved script
    expect(created).toEqual(rows.map((r) => r.id));
    expect(q('SELECT text FROM dialogue_line ORDER BY scene_id, order_key').map((r) => r.text).sort()).toEqual(['line 1', 'line 2', 'line 3']); // 2.01 inserts the rows (R-P1a)

    const film = readFileSync(join(project.root, 'context/film.md'), 'utf8');
    expect(film).toContain('S002 INT. ROOM 2 - DAY: Scene 2 happens.');
    expect(film).toContain('MARA (character)');
    expect(readFileSync(join(project.root, 'context/history/001.md'), 'utf8')).toBe(film);
    expect(q('SELECT rel_path, source FROM film_context_rev')).toEqual([{ rel_path: 'context/history/001.md', source: 'llm' }]);

    // the run output keeps the raw extraction as well
    const [run] = q("SELECT id, status, step FROM llm_run");
    expect(run).toMatchObject({ status: 'succeeded', step: 'script.extract' });
    const saved = JSON.parse(readFileSync(join(project.root, 'context/runs', run!.id as string, 'output.json'), 'utf8')) as ScriptExtractOutput;
    expect(saved.scenes[0]?.dialogue[0]?.text).toBe('line 1');
    expect(saved.subjects).toHaveLength(1);
  });

  it('persists subjects, sheet nodes, links and dialogue in the extraction transaction (2.01)', async () => {
    const o = out([scene(1, { characters: ['ALI'], dialogue: [{ speaker: 'Bo', text: 'hey', parenthetical: '(low)' }, { speaker: 'ali', text: 'yo', parenthetical: null }] }), scene(2)]);
    o.subjects = [{ kind: 'character', name: 'Ali', role: 'lead', ageRange: null, look: null, personality: null, voiceDescription: null, firstSceneNumber: 1, missing: ['role', 'look'] }];
    const backend = backendWith({ kind: 'ok', output: o });
    boot(() => backend);
    open();
    const types: string[] = [];
    for (const t of ['subject.upserted', 'look.upserted', 'node.upserted'] as const) project.events.on(t, () => void types.push(t));
    const { scenesNodeId } = approveScript();
    await listener.idle();
    expect(errors).toEqual([]);
    expect(nodeState(scenesNodeId).state).toBe('ready');
    // scene(2) names MARA, who is not in subjects[]: name-only.
    const subjects = q('SELECT id, name, kind, fields_json FROM subject ORDER BY name');
    expect(subjects.map((s) => s.name)).toEqual(['Ali', 'Bo', 'MARA', 'ROOM 1', 'ROOM 2']); // the scene locations become name-only location subjects (Q-2-11)
    const ali = JSON.parse(subjects[0]!.fields_json as string) as Record<string, { value: string | null; source: string; missing: boolean }>;
    expect(ali.role).toEqual({ value: 'lead', source: 'script', missing: false });
    expect(ali.look).toEqual({ value: null, source: 'script', missing: true }); // code, not the model's missing[]
    expect(q("SELECT idem_key FROM node WHERE type='elements'")).toEqual([{ idem_key: 'elements:root' }]);
    expect(q("SELECT COUNT(*) AS n FROM node WHERE type='sheet'")[0]).toEqual({ n: 0 });
    expect(q('SELECT COUNT(DISTINCT node_id) AS n FROM subject')[0]).toEqual({ n: 1 });
    expect(q("SELECT COUNT(*) AS n FROM card WHERE kind='sheet'")[0]).toEqual({ n: 5 });
    expect(q('SELECT COUNT(*) AS n FROM look WHERE name = ?', 'Variant 1')[0]).toEqual({ n: 5 });
    // every dialogue line has a character speaker (R-P1a, R-P2)
    const lines = q("SELECT d.text, s.kind, s.name FROM dialogue_line d JOIN subject s ON s.id = d.speaker_subject_id WHERE d.scene_id = (SELECT id FROM scene ORDER BY order_key LIMIT 1) ORDER BY d.order_key");
    expect(lines).toEqual([{ text: 'hey', kind: 'character', name: 'Bo' }, { text: 'yo', kind: 'character', name: 'Ali' }]);
    expect(q('SELECT COUNT(*) AS n FROM dialogue_line WHERE speaker_subject_id IS NULL')[0]).toEqual({ n: 0 });
    expect(types).toEqual(expect.arrayContaining(['subject.upserted', 'look.upserted', 'node.upserted']));
  });

  it('a second approve does not duplicate subjects or sheet nodes', async () => {
    const backend = backendWith({ kind: 'ok', output: out() }, { kind: 'ok', output: out() });
    boot(() => backend);
    open();
    const { versionId } = approveScript();
    approve.handle(handlerCtx(), { versionId });
    await listener.idle();
    expect(q('SELECT COUNT(*) AS n FROM subject')[0]).toEqual({ n: 4 }); // MARA + three scene locations
    expect(q("SELECT COUNT(*) AS n FROM node WHERE type = 'elements'")[0]).toEqual({ n: 1 });
  });

  it('two chunks (DL-27): the same character in both chunks is one subject; a speaker first seen in chunk 2 is a character subject', async () => {
    const text = Array.from({ length: 31 }, (_, i) => `INT. PLACE ${i + 1} - DAY\nAction.\n`).join('\n');
    const one = out([scene(1, { characters: ['Ali'], location: null, dialogue: [] })]);
    one.subjects = [{ kind: 'character', name: 'Ali', role: null, ageRange: '30s', look: null, personality: null, voiceDescription: null, firstSceneNumber: 1 }];
    const two = out([scene(1, { characters: ['ali'], location: null, dialogue: [{ speaker: 'Cy', text: 'late', parenthetical: null }] })]);
    two.subjects = [{ kind: 'character', name: 'ALI', role: 'lead', ageRange: null, look: null, personality: null, voiceDescription: null, firstSceneNumber: 1 }];
    const backend = backendWith({ kind: 'ok', output: one }, { kind: 'ok', output: two });
    boot(() => backend);
    open();
    approveScript(text);
    await listener.idle();
    expect(errors).toEqual([]);
    const rows = q('SELECT name, fields_json FROM subject ORDER BY name');
    expect(rows.map((r) => r.name)).toEqual(['Ali', 'Cy']);
    const ali = JSON.parse(rows[0]!.fields_json as string) as Record<string, { value: string | null }>;
    expect([ali.ageRange!.value, ali.role!.value]).toEqual(['30s', 'lead']); // nulls filled across chunks
    expect(q('SELECT d.text, s.name, s.kind FROM dialogue_line d JOIN subject s ON s.id = d.speaker_subject_id')).toEqual([{ text: 'late', name: 'Cy', kind: 'character' }]);
  });

  it('writes each scene as a `draft` scene stage and the project `scenes` stage as draft (V2-T12)', () => {
    open();
    persistExtraction(project, out([scene(1), scene(2)]), now);
    expect(q("SELECT status FROM stage_record WHERE subject_type = 'scene' AND stage = 'scene'")).toEqual([{ status: 'draft' }, { status: 'draft' }]);
    expect(q("SELECT status FROM stage_record WHERE subject_type = 'project' AND stage = 'scenes'")).toEqual([{ status: 'draft' }]);
  });

  it('puts every extracted scene in the implicit sequence (V5-T01)', () => {
    open();
    persistExtraction(project, out([scene(1), scene(2)]), now);
    expect(q('SELECT DISTINCT sequence_id AS q FROM scene')).toEqual([{ q: 'implicit_sequence' }]);
    expect(q('SELECT status FROM sequence')).toEqual([{ status: 'draft' }]);
  });

  const five = () => out([1, 2, 3, 4, 5].map((n) => scene(n)));
  const seq = (title: string, sceneNumbers: number[], actLabel: string | null = null) => ({ title, actLabel, summary: `${title} sum`, sceneNumbers });

  it('writes two proposed sequences over five scenes with ords, act labels and membership (SQ-07)', () => {
    open();
    const r = persistExtraction(project, { ...five(), sequences: [seq('Arrival', [1, 2], 'Act I'), seq('Chase', [3, 4, 5], 'Act II')] }, now);
    expect(r.warnings).toEqual([]);
    expect(q('SELECT title, act_label, summary, ord FROM sequence ORDER BY ord')).toEqual([
      { title: 'Arrival', act_label: 'Act I', summary: 'Arrival sum', ord: 0 },
      { title: 'Chase', act_label: 'Act II', summary: 'Chase sum', ord: 1 },
    ]);
    expect(q("SELECT id FROM sequence WHERE ord = 0")).toEqual([{ id: 'implicit_sequence' }]);
    const members = q('SELECT s.sequence_id AS sid FROM scene s ORDER BY s.order_key').map((r) => r.sid);
    expect(members.slice(0, 2)).toEqual(['implicit_sequence', 'implicit_sequence']);
    expect(new Set(members.slice(2)).size).toBe(1);
    expect(members[2]).not.toBe('implicit_sequence');
  });

  it('logs one warning through onSuccess for a rejected proposal', () => {
    open();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      step.onSuccess!(undefined as never, { ...five(), sequences: [seq('A', [1, 2]), seq('B', [2, 3, 4, 5])] }, { project, now } as never);
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]?.[0])).toContain('script.extract');
    } finally {
      warn.mockRestore();
    }
  });

  it('puts every scene in the implicit sequence for an old output without sequences', () => {
    open();
    expect(persistExtraction(project, five(), now).warnings).toEqual([]);
    expect(q('SELECT DISTINCT sequence_id AS q FROM scene')).toEqual([{ q: 'implicit_sequence' }]);
    expect(q('SELECT COUNT(*) AS n FROM sequence')).toEqual([{ n: 1 }]);
  });

  it('falls back with one warning for an overlapping, gapped or out-of-order proposal', () => {
    for (const bad of [[seq('A', [1, 2, 3]), seq('B', [3, 4, 5])], [seq('A', [1, 2]), seq('B', [4, 5])], [seq('A', [3, 4, 5]), seq('B', [1, 2])]]) {
      open();
      const r = persistExtraction(project, { ...five(), sequences: bad }, now);
      expect(r.warnings).toHaveLength(1);
      expect(q('SELECT DISTINCT sequence_id AS q FROM scene')).toEqual([{ q: 'implicit_sequence' }]);
      expect(q('SELECT COUNT(*) AS n FROM sequence')).toEqual([{ n: 1 }]);
      svc.close(project.id);
      project = undefined as never;
    }
  });

  it('keeps null fields as NULL columns and computes missing[] in code, ignoring the model', () => {
    open();
    const modelSays = { ...scene(2, { slugline: null, estDurationSec: null }), missing: ['summary'] };
    const o: ScriptExtractOutput = { ...out([scene(1), modelSays]), subjects: [{ ...out().subjects[0]!, missing: ['look'] }] };
    const r = persistExtraction(project, o, now);
    expect(r.sceneMissing).toEqual([[], ['slugline', 'estDurationSec']]);
    expect(r.subjectMissing).toEqual([['role', 'look', 'personality', 'voiceDescription']]);
    expect(scenes().map((s) => [s.slugline, s.est_duration_sec])).toEqual([['INT. ROOM 1 - DAY', 30], [null, null]]);
    expect(scenes()[1]?.folder_name).toBe('S002_room-2'); // slugline null -> location
  });

  it('orders scenes by number, whatever order the model returned them in', () => {
    open();
    persistExtraction(project, out([scene(3), scene(1), scene(2)]), now);
    expect(scenes().map((s) => s.summary)).toEqual(['Scene 1 happens.', 'Scene 2 happens.', 'Scene 3 happens.']);
  });

  it('folder names: INT./EXT. prefix dropped, a missing slugline falls back to the location, then to "scene"', () => {
    expect(sceneFolderName(12, { slugline: 'EXT. ROOFTOP - NIGHT', location: null })).toBe('S012_rooftop-night');
    expect(sceneFolderName(1, { slugline: 'INT./EXT. CAR', location: null })).toBe('S001_car');
    expect(sceneFolderName(3, { slugline: null, location: 'Old Mill' })).toBe('S003_old-mill');
    expect(sceneFolderName(4, { slugline: null, location: null })).toBe('S004_scene');
  });

  it('retries once on invalid output, then succeeds', async () => {
    const backend = backendWith({ kind: 'ok', output: { scenes: 'nope' }, session: 's1' }, { kind: 'ok', output: out(), session: 's1' });
    boot(() => backend);
    open();
    const { scenesNodeId } = approveScript();
    await listener.idle();
    expect(backend.calls.map((c) => c.method)).toEqual(['run', 'continue']);
    expect(nodeState(scenesNodeId).state).toBe('ready');
    expect(scenes()).toHaveLength(3);
    expect(q('SELECT status FROM llm_run ORDER BY started_at, rowid').map((r) => r.status)).toEqual(['failed', 'succeeded']);
  });

  it('invalid twice: node failed with llm_invalid_output, no scenes, no film.md', async () => {
    const backend = backendWith({ kind: 'ok', output: {}, session: 's' }, { kind: 'ok', output: {}, session: 's' });
    boot(() => backend);
    open();
    const { scenesNodeId } = approveScript();
    await listener.idle();
    const n = nodeState(scenesNodeId);
    expect(n.state).toBe('failed');
    expect(JSON.parse(n.r!)).toMatchObject({ code: 'llm_invalid_output' });
    expect(scenes()).toEqual([]);
    expect(existsSync(join(project.root, 'context/film.md'))).toBe(false);
  });

  it('signed out: node paused, nothing written', async () => {
    const backend = backendWith({ kind: 'error', error: fakeError('llm_signed_out') });
    boot(() => backend);
    open();
    const { scenesNodeId } = approveScript();
    await listener.idle();
    expect(nodeState(scenesNodeId).state).toBe('paused');
    expect(scenes()).toEqual([]);
    expect(q('SELECT * FROM film_context_rev')).toEqual([]);
  });

  it('a second approve (same version) runs exactly one extraction', async () => {
    const backend = backendWith({ kind: 'ok', output: out() }, { kind: 'ok', output: out() });
    boot(() => backend);
    open();
    const { versionId, scenesNodeId } = approveScript();
    const again = approve.handle(handlerCtx(), { versionId }) as { scenesNodeId: string; existing: boolean };
    expect(again).toEqual({ scenesNodeId, existing: true });
    await listener.idle();
    expect(backend.calls).toHaveLength(1);
    expect(scenes()).toHaveLength(3);
    expect(q('SELECT COUNT(*) AS n FROM film_context_rev')[0]).toEqual({ n: 1 });
  });

  it('a failed write rolls back with the node: run and node end failed, never ready without scenes (Q-1-111)', async () => {
    const backend = backendWith({ kind: 'ok', output: out() });
    boot(() => backend);
    open();
    project.db.sqlite.prepare("INSERT INTO scene (id, order_key, folder_name) VALUES ('x', 'a', 'S001_room-1-day')").run(); // folder collision
    const states: string[] = [];
    project.events.on('node.upserted', (e) => void (typeof e.data.state === 'string' && states.push(e.data.state)));
    const { scenesNodeId } = approveScript();
    await listener.idle();
    const n = nodeState(scenesNodeId);
    expect(n.state).toBe('failed');
    expect(JSON.parse(n.r!)).toMatchObject({ code: 'internal', retryable: false });
    expect(states).not.toContain('ready');
    expect(q('SELECT status FROM llm_run')).toEqual([{ status: 'failed' }]);
    expect(scenes().map((s) => s.id)).toEqual(['x']);
    expect(q('SELECT * FROM film_context_rev')).toEqual([]);
  });

  it('ready and the scene rows commit together: the node is never ready while scenes are missing', async () => {
    const backend = backendWith({ kind: 'ok', output: out() });
    boot(() => backend);
    open();
    let scenesNodeId = '';
    const seen: number[] = [];
    project.events.on('node.upserted', (e) => {
      if (e.entityId === scenesNodeId && e.data.state === 'ready') seen.push(scenes().length); // listeners fire after commit
    });
    scenesNodeId = approveScript().scenesNodeId;
    await listener.idle();
    expect(seen).toEqual([3]);
  });

  it('starting the scenes work twice at once runs one extraction (in-flight guard)', async () => {
    let release!: () => void;
    const wait = new Promise<void>((r) => (release = r));
    const backend = backendWith({ kind: 'ok', output: out(), wait });
    const runner = boot(() => backend);
    open();
    const { scenesNodeId } = approveScript(); // the listener starts the first run and holds on `wait`
    const env = { project, runner, node: { id: scenesNodeId, type: 'scenes', idemKey: (q('SELECT idem_key AS k FROM node WHERE id = ?', scenesNodeId)[0] as { k: string }).k }, now: () => now };
    await new Promise((r) => setTimeout(r, 20));
    await scenesWork.prepare(env)(); // returns at once: the node is already being worked
    release();
    await listener.idle();
    expect(backend.calls).toHaveLength(1);
    expect(scenes()).toHaveLength(3);
  });

  it('output of the S2.4 5-scene recording validates against the step schema', () => {
    expect(ScriptExtractOutputSchema.safeParse(JSON.parse(readFileSync(SAMPLE, 'utf8'))).success).toBe(true);
  });
});

describe('approve -> extraction (unreadable script)', () => {
  it('leaves every scene text NULL, keeps script_version_id, and the node ends ready', async () => {
    const backend = backendWith({ kind: 'ok', output: out() });
    boot(() => backend);
    open();
    const { scenesNodeId, versionId } = approveScript();
    const rel = (q('SELECT rel_path AS p FROM script_version WHERE id = ?', versionId)[0] as { p: string }).p;
    rmSync(join(project.root, rel)); // sync, before the listener's async work reaches persistExtraction
    await listener.idle();
    expect(errors).toEqual([]);
    expect(nodeState(scenesNodeId)).toEqual({ state: 'ready', r: null });
    const rows = scenes();
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r.text)).toEqual([null, null, null]);
    expect(rows.map((r) => r.script_version_id)).toEqual([versionId, versionId, versionId]);
  });
});

describe('approve -> extraction (claude-cli against fake claude)', () => {
  function cliBoot(scenarioEnv: Record<string, string>): { logFile: string } {
    const logFile = join(dir, 'calls.ndjson');
    const env = { ...process.env, KINE_FAKE_CLAUDE_STATE: join(dir, 'state'), KINE_FAKE_CLAUDE_LOG: logFile, ...scenarioEnv };
    const backend = createClaudeCliBackend({ runner: new NodeProcessRunner({ killGraceMs: 200 }), getOverridePath: () => FAKE, tempDir: dir, now: () => Date.now(), env });
    boot(() => backend);
    return { logFile };
  }

  it.each(['ok', 'extract-5'])('scenario %s: the S2.4 5-scene output fills the scenes node; the zod JSON Schema reaches the CLI', async (scenario) => {
    const { logFile } = cliBoot({ KINE_FAKE_CLAUDE_SCENARIO: scenario });
    open();
    const slugs = ['INT. READING ROOM - MORNING', 'INT. ARCHIVE ROOM - DUSK', 'INT. ARCHIVE ROOM - DAY', 'INT. NIGHT WARD - EVENING', 'EXT. READING ROOM - NIGHT'];
    const body = (i: number): string => `Action of scene ${i + 1}.`;
    const { scenesNodeId, versionId } = approveScript(slugs.map((s, i) => `${s}\n${body(i)}\n`).join('\n'));
    await listener.idle();
    expect(errors).toEqual([]);
    expect(nodeState(scenesNodeId)).toEqual({ state: 'ready', r: null });
    const rows = scenes();
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.text)).toEqual(slugs.map((s, i) => `${s}\n${body(i)}`)); // S2-T07
    expect(rows.map((r) => r.script_version_id)).toEqual(slugs.map(() => versionId));
    expect(rows[0]).toMatchObject({ folder_name: 'S001_reading-room-morning', slugline: 'INT. READING ROOM - MORNING', est_duration_sec: 65 });
    const call = readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { argv: string[] }).find((c) => c.argv.some((a) => a.includes('script.extract')))!; // the one call carrying the step's schema
    // the argv element that parses as the schema object (no CLI flag names outside backends/, G3)
    const schema = call.argv.flatMap((a) => { try { return [JSON.parse(a) as { title: string }]; } catch { return []; } })[0]!;
    const expected = { ...(z.toJSONSchema(step.output.meta({ title: 'script.extract' }), { target: 'draft-7' }) as Record<string, unknown>) };
    delete expected.$schema; // DL-67: the backend drops root $schema
    expect(schema).toEqual(expected);
    expect(schema.title).toBe('script.extract');
    expect(readFileSync(join(project.root, 'context/film.md'), 'utf8')).toContain('## Scenes');
  });
});
