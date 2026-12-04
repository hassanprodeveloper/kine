// V10-T01: prepare one project folder per case × setting through the engine's own commands, then read reviewed takes back.
// It never generates, never reads a key and never opens the network (Q-V10-1): the real run happens in the app.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { kineError } from '../errors';
import { checkBudget, type Quote } from './budget';
import { LOCAL_DESKTOP_CLIENT_ID, RUBRIC_AXES, type Envelope, type RubricAxis } from '@kine/schema';
import appDbModule from '../app/app-db.module';
import catalogModule, { catalogModules } from '../catalog.module';
import { defineModule } from '../modules';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import projectModule from '../project/project.module';
import { openProjectDb } from '../project/db';
import { readReviewRecord } from '../review/record';
import { EVAL_CASES } from './cases';
import type { EvalCase, EvalSetting, RunConfig } from './config';
import { EVAL_SETTINGS } from './settings';
import type { ResultRow } from './table';

const migrations = resolve(__dirname, '../../../../migrations');

export interface Cell {
  cellId: string;
  root: string;
  evalCase: EvalCase;
  setting: EvalSetting;
}
export interface PreparedCell {
  cellId: string;
  root: string;
  promptPreview: string;
}

const CELL_FILE = 'cell.json';
/** The ownership sentence the formatter writes (`prompt/format.ts` step 1a). */
const OWNERSHIP = /^The (character|prop|location|object|place) in .+ is .+\./m;

function pick<T extends { id: string }>(all: readonly T[], ids: readonly string[] | undefined, what: string): T[] {
  if (ids === undefined) return [...all];
  return ids.map((id) => {
    const found = all.find((x) => x.id === id);
    if (found === undefined) throw new Error(`Unknown ${what} id: ${id}`);
    return found;
  });
}

/** Case × setting, cases first, in the order of the lists (or of the filters). */
export function cellsOf(config: Pick<RunConfig, 'outDir' | 'cases' | 'settings'>): Cell[] {
  const cases = pick(EVAL_CASES, config.cases, 'case');
  const settings = pick(EVAL_SETTINGS, config.settings, 'setting');
  return cases.flatMap((evalCase) =>
    settings.map((setting) => {
      const cellId = `${evalCase.id}__${setting.id}`;
      return { cellId, root: join(config.outDir, cellId), evalCase, setting };
    }),
  );
}

export interface EvalRig {
  engine: Engine;
  /** Sends a command or query and returns its data; throws on an error result. */
  send<T = unknown>(kind: 'command' | 'query', type: string, payload: unknown, stream?: string): Promise<T>;
  /** Count of calls the fake host saw that could reach a provider (process spawns). Always 0 in a clean run. */
  hostCalls: { spawn: number };
  stop(): Promise<void>;
}

/** Stands in for the vault so every catalog model counts as usable (as `test/fake-credentials.ts`): it holds no key and nothing is sent. */
const fakeVault = defineModule({
  id: 'eval-fake-vault',
  dependsOn: ['project'],
  init: (c) => {
    const providers = new Set(Object.values(catalogModules).map((m) => (m as { manifest: { provider: string } }).manifest.provider));
    c.provide('credentials', { list: () => [...providers].map((provider) => ({ provider, kind: 'api_key' as const, last4: null, status: 'valid' as const, testedAt: null })) } as never);
  },
});

/** An in-process engine on `dir` with a fake host: no provider transport, no credentials. */
export async function createEvalRig(dir: string): Promise<EvalRig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const hostCalls = { spawn: 0 };
  const host = {
    process: { spawn: () => (hostCalls.spawn++, Promise.reject(new Error('eval harness: no process'))) },
    clock: { now: () => Date.now() },
    timers,
    transport,
  } as unknown as HostPorts;
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, fakeVault],
  });
  const send: EvalRig['send'] = async (kind, type, payload, stream = 'app') => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) }));
    for (let i = 0; i < 2000; i++) {
      const r = sent.find((m): m is Extract<Envelope, { kind: 'result' }> => m.kind === 'result' && m.id === id);
      if (r) {
        if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
        return r.data as never;
      }
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  return { engine, send, hostCalls, stop: () => engine.stop() };
}

async function prepareCell(rig: EvalRig, config: RunConfig, cell: Cell): Promise<PreparedCell> {
  const { evalCase: c, setting } = cell;
  const created = await rig.send<{ id: string; absPath: string }>('command', 'project.create', { name: `${c.title} · ${setting.label}`, videoType: c.film.videoType });
  await rig.send('command', 'project.open', { id: created.id });
  const stream = `project:${created.id}`;
  const cmd = <T>(type: string, payload: unknown) => rig.send<T>('command', type, payload, stream);

  await cmd('style.update', { style: { freeText: c.style.text } });
  const ids = new Map<string, string>();
  for (const s of c.subjects) {
    const r = await cmd<{ subjectId: string }>('subject.create', { kind: s.kind, name: s.name, fields: { look: s.description } });
    ids.set(s.key, r.subjectId);
  }
  const scene = await cmd<{ id: string }>('scene.create', { slugline: c.scene.heading });
  // No command links a subject to a scene, so the bible names the people without a subject link (A-V10-T01-1).
  const bible = { ...c.scene.bible, present: c.scene.bible.present.map((p) => ({ ...p, subjectId: null })) };
  await cmd('scene.setBible', { sceneId: scene.id, bible });
  // Both only create the Shots node: the engine has no LLM runner here, so nothing is split or generated.
  await cmd('scene.approve', { sceneId: scene.id });
  await cmd('scene.generateVideos', { sceneId: scene.id });
  const shot = await cmd<{ shotId: string }>('shot.create', { sceneId: scene.id, prompt: c.shot.subjectAction, durationSec: c.shot.durationSec });
  const dialogue = c.shot.dialogue.map((d) => {
    const speakerSubjectId = ids.get(d.speaker);
    if (speakerSubjectId === undefined) throw new Error(`Case ${c.id}: dialogue speaker ${d.speaker} is not a subject key`);
    return { speakerSubjectId, line: d.line, delivery: d.delivery };
  });
  await cmd('shot.update', {
    shotId: shot.shotId,
    modelId: config.videoModelId,
    // shot.create stores the prompt as an override; the cell must show what the formatter builds from the spec.
    clearOverride: true,
    spec: {
      subjectAction: c.shot.subjectAction,
      shotSize: c.shot.shotSize,
      cameraAngle: c.shot.cameraAngle,
      cameraMovement: c.shot.cameraMovement,
      lens: null,
      lighting: null,
      mood: null,
      environment: null,
      dialogue,
      sound: null,
      durationSec: c.shot.durationSec,
      references: [],
      continuityNotes: null,
      negative: null,
    },
  });
  await cmd('style.setPolicy', setting.stylePolicy);
  await cmd('project.setPromptSwitches', setting.promptSwitches);
  const preview = await rig.send<{ prompt: string }>('query', 'shot.promptPreview', { shotId: shot.shotId }, stream);
  await rig.send('command', 'project.close', { id: created.id });

  mkdirSync(config.outDir, { recursive: true });
  if (existsSync(cell.root)) throw new Error(`Cell folder already exists: ${cell.root}`);
  renameSync(created.absPath, cell.root);
  writeFileSync(join(cell.root, CELL_FILE), `${JSON.stringify({ cellId: cell.cellId, caseId: c.id, settingId: setting.id, hypothesis: setting.hypothesis, hasOwnership: OWNERSHIP.test(preview.prompt) }, null, 2)}\n`);
  return { cellId: cell.cellId, root: cell.root, promptPreview: preview.prompt };
}

/** Writes one project folder per cell under `config.outDir`; the rig's projects root must be a different folder. */
export async function prepareRun(rig: EvalRig, config: RunConfig, confirm: number | null): Promise<{ cells: PreparedCell[]; quote: Quote }> {
  const all = cellsOf(config);
  // The quote is checked first: a refusal writes nothing (V10-T02).
  const budget = checkBudget(config, all, confirm);
  if (!budget.ok) throw kineError('invalid_request', `${budget.reason}: ${budget.message}`);
  const out: PreparedCell[] = [];
  for (const cell of all) out.push(await prepareCell(rig, config, cell));
  return { cells: out, quote: budget.quote };
}

interface CellFile {
  hasOwnership: boolean;
}
const readCellFile = (root: string): CellFile | null => {
  const f = join(root, CELL_FILE);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as CellFile) : null;
};

const emptyScores = (): Record<RubricAxis, number | null> => Object.fromEntries(RUBRIC_AXES.map((a) => [a, null])) as Record<RubricAxis, number | null>;

/** Reads the reviewed `shot_video` takes of every cell back into one row per cell. */
export function collectRun(config: Pick<RunConfig, 'outDir' | 'cases' | 'settings'>): ResultRow[] {
  return cellsOf(config).map(({ cellId, root, evalCase, setting }) => {
    const row: ResultRow = { cellId, caseId: evalCase.id, settingId: setting.id, hypothesis: setting.hypothesis, takesReviewed: 0, meanScores: emptyScores(), passRate: null, qcErrors: 0, status: 'not run' };
    if (!existsSync(join(root, 'project.db'))) return row;
    // Q-V10-5, Q-V7-9: Generate sends no character refs yet, so a baseline without an ownership sentence cannot show H2.
    if (setting.hypothesis === 'H2' && readCellFile(join(config.outDir, `${evalCase.id}__baseline`))?.hasOwnership !== true) return { ...row, status: 'not measurable' };
    const db = openProjectDb(root, { migrationsFolder: migrations });
    try {
      const takes = db.sqlite.prepare("SELECT t.id FROM take t JOIN card c ON c.id = t.card_id WHERE c.kind = 'shot_video' AND t.deleted_at IS NULL ORDER BY t.created_at, t.number").all() as { id: string }[];
      const reviews = takes.map((t) => readReviewRecord(db.sqlite, t.id)).filter((r) => r.review !== null);
      if (reviews.length === 0) return row;
      const sums = emptyScores();
      for (const a of RUBRIC_AXES) sums[a] = reviews.reduce((s, r) => s + r.review!.scores[a], 0) / reviews.length;
      return {
        ...row,
        takesReviewed: reviews.length,
        meanScores: sums,
        passRate: reviews.filter((r) => r.review!.pass).length / reviews.length,
        qcErrors: reviews.reduce((s, r) => s + (r.qc?.findings.filter((f) => f.severity === 'error').length ?? 0), 0),
        status: 'ok' as const,
      };
    } finally {
      db.close();
    }
  });
}

/** Removes the rig's scratch folders (user data and the projects root the cells were moved out of). */
export function cleanRigDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true });
}
