// Chunked script.extract (Task 1.22a, DL-27): the pure split/merge functions, then the approve -> scenes flow over
// the FakeBackend with scripts long enough to be chunked.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ScriptExtractOutput } from '@kine/schema';
import { openAppDb, type AppDb } from '../../app/db';
import { command as approve } from '../../commands/script/approve';
import { saveScriptVersion } from '../../commands/script/paste';
import type { HandlerCtx } from '../../commands/define';
import { StreamHub } from '../../events/stream-hub';
import type { Paths, Timers } from '../../host/ports';
import type { EngineContext } from '../../modules';
import { hook as scriptNode } from '../../project/hooks/script-node';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { createFakeBackend, fakeError } from '../backends/fake';
import type { LlmBackend } from '../backend';
import type { NodeState } from '../../domain/node';
import { createStepRunner, type StepRunner } from '../runner';
import { buildStepRegistry } from './registry';
import { step } from './script-extract';
import { mergeExtractResults, splitScriptIntoChunks } from './script-extract-chunks';
import { starter as scenesWork } from '../../node-work/scenes';
import { attachScriptApproved, type ScriptApprovedListener } from '../triggers/script-approved.module';

const migrations = resolve(__dirname, '../../../../../migrations');
const SCRIPT_120 = fileURLToPath(new URL('../../../../../spikes/cli/fixtures/scripts/script-120min.md', import.meta.url));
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
const q = (sql: string, ...args: unknown[]) => project.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const nodeState = (id: string) => (q('SELECT state, state_reason_json AS r FROM node WHERE id = ?', id)[0] as { state: string; r: string | null });
const scenes = () => q('SELECT * FROM scene ORDER BY order_key');


const script = (n: number): string => Array.from({ length: n }, (_, i) => `INT. ROOM ${i + 1} - DAY\nMara waits.\n\n`).join('');
const subj = (name: string, first: number, over: Partial<ScriptExtractOutput['subjects'][number]> = {}): ScriptExtractOutput['subjects'][number] => ({
  kind: 'character', name, role: null, ageRange: null, look: null, personality: null, voiceDescription: null, firstSceneNumber: first, ...over,
});
/** A chunk result of `count` scenes numbered from 1, with the given subjects. */
const chunkOut = (count: number, subjects: ScriptExtractOutput['subjects'] = [subj('MARA', 1)]): ScriptExtractOutput => ({
  scenes: Array.from({ length: count }, (_, i) => scene(i + 1)),
  subjects,
});

describe('splitScriptIntoChunks', () => {
  it('splits the 120-scene fixture into 5 chunks of at most 25 scenes that rejoin to the input', () => {
    const text = readFileSync(SCRIPT_120, 'utf8');
    const chunks = splitScriptIntoChunks(text);
    expect(chunks).toHaveLength(5);
    for (const c of chunks) expect(c.split('\n').filter((l) => /^\s*(INT|EXT)\./i.test(l)).length).toBeLessThanOrEqual(25);
    expect(chunks.join('')).toBe(text);
  });

  it('keeps 30 headings, or none, as one call; splits 31', () => {
    expect(splitScriptIntoChunks(script(30))).toEqual([script(30)]);
    expect(splitScriptIntoChunks('just prose, no headings')).toEqual(['just prose, no headings']);
    expect(splitScriptIntoChunks(script(31))).toHaveLength(2);
  });

  it('treats INT./EXT., EXT./INT. and I/E as headings, case-insensitively, and puts any preamble in chunk 1', () => {
    const lines = ['Title page\n', ...Array.from({ length: 40 }, (_, i) => ['int./ext. CAR - DAY\n', 'EXT./INT. PORCH\n', 'I/E DOOR\n', 'ext. YARD\n'][i % 4] + 'x\n')];
    const chunks = splitScriptIntoChunks(lines.join(''));
    expect(chunks).toHaveLength(2);
    expect(chunks[0]!.startsWith('Title page')).toBe(true);
    expect(chunks.join('')).toBe(lines.join(''));
  });
});

describe('mergeExtractResults', () => {
  it('renumbers scenes across chunks, dedupes subjects by case-insensitive name with the minimum first scene', () => {
    const merged = mergeExtractResults([
      chunkOut(2, [subj('MARA', 2), subj('Jon', 1, { role: 'cop' })]),
      chunkOut(3, [subj('Mara', 1, { ageRange: '30s' }), subj('Cafe', 3, { kind: 'location' })]),
    ]);
    expect(merged.scenes.map((s) => s.number)).toEqual([1, 2, 3, 4, 5]);
    expect(merged.scenes.map((s) => s.slugline)).toEqual(['INT. ROOM 1 - DAY', 'INT. ROOM 2 - DAY', 'INT. ROOM 1 - DAY', 'INT. ROOM 2 - DAY', 'INT. ROOM 3 - DAY']);
    expect(merged.subjects.map((s) => [s.name, s.firstSceneNumber])).toEqual([['MARA', 2], ['Jon', 1], ['Cafe', 5]]);
    expect(merged.subjects[0]).toMatchObject({ ageRange: '30s' }); // null filled from the later chunk
  });

  it('drops a model-supplied missing[] (recomputed from nulls in code)', () => {
    const part = chunkOut(1);
    part.scenes[0] = { ...part.scenes[0]!, missing: ['everything'] };
    part.subjects[0] = { ...part.subjects[0]!, missing: ['x'] };
    const merged = mergeExtractResults([part]);
    expect(merged.scenes[0]).not.toHaveProperty('missing');
    expect(merged.subjects[0]).not.toHaveProperty('missing');
  });
});

describe('chunked extraction (FakeBackend)', () => {
  const LONG = script(60); // 3 chunks of 20
  const approveLong = (): { versionId: string; scenesNodeId: string } => {
    const { versionId } = saveScriptVersion(handlerCtx(), LONG, 'pasted');
    const r = approve.handle(handlerCtx(), { versionId }) as { scenesNodeId: string };
    return { versionId, ...r };
  };
  const nodeRow = (id: string) => q('SELECT id, type, state, idem_key AS idemKey FROM node WHERE id = ?', id)[0] as { id: string; type: string; state: NodeState; idemKey: string };
  const retry = async (runner: StepRunner, id: string): Promise<void> => {
    await scenesWork.prepare({ project, runner, node: nodeRow(id), now: () => now })();
  };

  it('runs 3 chunks through the queue (max 2 at once) and persists ONE merged scene set with the node ready', async () => {
    const backend = createFakeBackend({
      script: [
        { kind: 'ok', output: chunkOut(20, [subj('MARA', 1)]) },
        { kind: 'ok', output: chunkOut(20, [subj('mara', 4)]) },
        { kind: 'ok', output: chunkOut(20, [subj('Mara', 2), subj('Jon', 5)]) },
      ],
    });
    boot(() => backend);
    open();
    const phases: string[] = [];
    project.events.on('llm.progress', (e) => void phases.push(e.data.phase));
    const { scenesNodeId } = approveLong();
    await listener.idle();
    expect(errors).toEqual([]);
    expect(backend.calls).toHaveLength(3);
    expect(backend.maxActive).toBeLessThanOrEqual(2);
    expect(phases).toEqual(['chunk 1/3', 'chunk 2/3', 'chunk 3/3']);
    expect(nodeState(scenesNodeId)).toEqual({ state: 'ready', r: null });
    expect(scenes()).toHaveLength(60);
    expect(q('SELECT COUNT(*) AS n FROM film_context_rev')[0]).toEqual({ n: 1 });
    expect(readFileSync(join(project.root, 'context/film.md'), 'utf8')).toMatch(/MARA/);
    expect(q('SELECT attempt, status FROM llm_run ORDER BY rowid')).toEqual([1, 2, 3].map(() => ({ attempt: 1, status: 'succeeded' })));
  });

  it('nothing is written until all chunks succeed: a failed chunk 2 fails the node naming it, no scenes', async () => {
    const backend = createFakeBackend({
      script: [{ kind: 'ok', output: chunkOut(20) }, { kind: 'error', error: fakeError('llm_failed', 'boom') }, { kind: 'ok', output: chunkOut(20) }],
    });
    boot(() => backend);
    open();
    const { scenesNodeId } = approveLong();
    await listener.idle();
    const n = nodeState(scenesNodeId);
    expect(n.state).toBe('failed');
    expect(JSON.parse(n.r!)).toMatchObject({ code: 'llm_failed', message: expect.stringContaining('Chunk 2/3') });
    expect(scenes()).toEqual([]);
    expect(q('SELECT * FROM film_context_rev')).toEqual([]);
  });

  it('Retry resumes at the failed chunk: completed chunks are not run again', async () => {
    const backend = createFakeBackend({
      script: [{ kind: 'ok', output: chunkOut(20) }, { kind: 'error', error: fakeError('llm_failed', 'boom') }, { kind: 'ok', output: chunkOut(20) }],
    });
    const runner = boot(() => backend);
    open();
    const { scenesNodeId } = approveLong();
    await listener.idle();
    expect(nodeState(scenesNodeId).state).toBe('failed');
    expect(backend.calls).toHaveLength(2); // chunk 3 was still queued when chunk 2 failed: aborted, never started

    backend.push({ kind: 'ok', output: chunkOut(20) }, { kind: 'ok', output: chunkOut(20) });
    await retry(runner, scenesNodeId);
    expect(backend.calls).toHaveLength(4); // chunks 2 and 3 only; chunk 1 was reused from its output.json
    expect(nodeState(scenesNodeId)).toEqual({ state: 'ready', r: null });
    expect(scenes()).toHaveLength(60);
  });

  it('signed out: node paused, nothing written', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'error', error: fakeError('llm_signed_out') }, { kind: 'error', error: fakeError('llm_signed_out') }, { kind: 'error', error: fakeError('llm_signed_out') }] });
    boot(() => backend);
    open();
    const { scenesNodeId } = approveLong();
    await listener.idle();
    expect(nodeState(scenesNodeId).state).toBe('paused');
    expect(scenes()).toEqual([]);
  });

  it('a script of 30 scenes is one plain call (runStep path)', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: chunkOut(30) }] });
    boot(() => backend);
    open();
    const { versionId } = saveScriptVersion(handlerCtx(), script(30), 'pasted');
    const { scenesNodeId } = approve.handle(handlerCtx(), { versionId }) as { scenesNodeId: string };
    await listener.idle();
    expect(backend.calls).toHaveLength(1);
    expect(nodeState(scenesNodeId).state).toBe('ready');
    expect(scenes()).toHaveLength(30);
  });
});

describe('mergeExtractResults sequences (V5-T04)', () => {
  const sc = (number: number) => ({ number, slugline: null, summary: null, characters: [], location: null, estDurationSec: null, dialogue: [] });
  const part = (n: number, sequences?: { title: string; actLabel: string | null; summary: string | null; sceneNumbers: number[] }[]) => ({
    ...(sequences === undefined ? {} : { sequences }),
    scenes: Array.from({ length: n }, (_, i) => sc(i + 1)),
    subjects: [],
  });
  it('keeps each chunk\'s sequences separate and renumbered by the scene offset', () => {
    const m = mergeExtractResults([
      part(3, [{ title: 'A', actLabel: null, summary: null, sceneNumbers: [1, 2] }, { title: 'B', actLabel: null, summary: null, sceneNumbers: [3] }]),
      part(2, [{ title: 'C', actLabel: 'Act II', summary: null, sceneNumbers: [1, 2] }]),
    ]);
    expect(m.sequences?.map((q) => [q.title, q.sceneNumbers])).toEqual([['A', [1, 2]], ['B', [3]], ['C', [4, 5]]]);
  });
  it('omits sequences when no chunk has them, and adds an unlisted scene to the scene before it', () => {
    expect(mergeExtractResults([part(2), part(1)]).sequences).toBeUndefined();
    const m = mergeExtractResults([part(3, [{ title: 'A', actLabel: null, summary: null, sceneNumbers: [1, 3] }])]);
    expect(m.sequences?.[0]?.sceneNumbers).toEqual([1, 2, 3]);
  });
});
