// S6-T24 (SK1, SK3, W12, H8): the five Claude Code steps run with the skills saved for their node, scene or Home.
// Real step registry, real node-work starters / command input builders, fake claude backend; only the first backend call matters.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { buildWritePromptInput } from '../commands/sheet/write-prompt';
import { ensureNode } from '../domain/node';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createFakeBackend, type FakeBackend } from '../llm/backends/fake';
import { createStepRunner, type StepRunner } from '../llm/runner';
import { discoverSteps } from '../llm/steps/registry';
import { starter as scenesStarter } from '../node-work/scenes';
import { starter as shotsStarter } from '../node-work/shots';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { HOME_STEP, writeProjectSelection } from './selection';
import { stepSkills } from './step-skills';
import type { SkillRow } from './store';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const rows = [
  { name: 'a', instructions: 'BODY A', enabled: true },
  { name: 'b', instructions: 'BODY B', enabled: true },
  { name: 'c', instructions: 'BODY C', enabled: false },
] as unknown as SkillRow[];

let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let backend: FakeBackend;
let runner: StepRunner;
let home: string[];
const now = 7_000_000;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-stepskills-'));
  home = [];
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => now },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
  project = svc.open(svc.create({ name: 'S', root: join(dir, 'projects') }).id);
  backend = createFakeBackend({ script: [{ kind: 'ok', output: {} } as never] });
  runner = createStepRunner({
    backend: () => backend,
    steps: discoverSteps(),
    clock: { now: () => now },
    timers,
    skills: (p, target, stepId) => stepSkills(p, target, stepId, { homeSelection: () => home, rows: () => rows }),
  });
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const mkNode = (type: string, idemKey: string): string =>
  project.tx((tx) => ensureNode(tx, { now, emit: (i) => project.events.emit(i) }, { type, canvas: 'root', refId: null, idemKey, x: 0, y: 0 } as never).nodeId);
const firstSkills = () => backend.calls[0]?.req?.skills;
const ORDERED = [{ name: 'b', body: 'BODY B' }, { name: 'a', body: 'BODY A' }];

interface Case {
  step: string;
  /** Where the selection is stored; runs the step once. */
  setup(): { target: string | null; run(): Promise<unknown> };
}
const cases: Case[] = [
  {
    step: 'script.extract',
    setup() {
      const script = mkNode('script', 'script');
      const scenes = mkNode('scenes', 'scenes:sv1');
      mkdirSync(join(project.root, 'script'), { recursive: true });
      writeFileSync(join(project.root, 'script', 'v1.md'), 'INT. ROOM\nAli waits.\n');
      project.db.sqlite.prepare("INSERT INTO script_version (id, version, source, rel_path, sha256, created_at) VALUES ('sv1',1,'pasted','script/v1.md','x',1)").run();
      return {
        target: script,
        run: () => scenesStarter.prepare({ project, runner, node: { id: scenes, type: 'scenes', idemKey: 'scenes:sv1' }, now: () => now })(),
      };
    },
  },
  {
    step: 'scene.splitShots',
    setup() {
      const sql = project.db.sqlite;
      sql.prepare("INSERT INTO scene (id, order_key, folder_name, slugline, summary, text) VALUES ('sc1','a','s1','INT. ROOM','Ali waits.','Ali waits.')").run();
      const shots = mkNode('shots', 'shots:sc1');
      return {
        target: 'sc1',
        run: () =>
          shotsStarter.prepare({
            project,
            runner,
            node: { id: shots, type: 'shots', idemKey: 'shots:sc1' },
            models: () => ({ catalog: { get: () => undefined, models: () => [] }, appDefaultVideoModel: null }),
            now: () => now,
          })(),
      };
    },
  },
  {
    step: 'sheet.writePrompt',
    setup() {
      const sheetNode = mkNode('sheet', 'sheet:chars');
      project.db.sqlite.prepare("INSERT INTO subject (id, node_id, kind, name, slug) VALUES ('su1',?,'character','Ali','ali')").run(sheetNode);
      project.db.sqlite.prepare("INSERT INTO look (id, subject_id, name, slug, description) VALUES ('lk1','su1','Variant 1','variant-1','tall')").run();
      const input = buildWritePromptInput(project.db.sqlite, { lookId: 'lk1', referenceAssetIds: [], skillIds: [] }, () => null, now);
      return { target: sheetNode, run: () => runner.runStep({ project }, { stepId: 'sheet.writePrompt', nodeId: sheetNode, input }) };
    },
  },
  {
    step: HOME_STEP,
    setup() {
      const card = mkNode('studio', 'studio:1');
      const input = {
        nodeId: card,
        prompt: 'a dock at dawn',
        modality: 'image' as const,
        capabilities: { modelId: 'm', promptMaxChars: 500 },
        options: {},
        references: [],
      };
      return { target: null, run: () => runner.runStep({ project }, { stepId: HOME_STEP, nodeId: card, input }) };
    },
  },
];

describe.each(cases)('$step skills', (c) => {
  const save = (target: string | null, names: string[]): void => (target === null ? void (home = names) : writeProjectSelection(project.db, target, c.step, names));
  it('passes two saved skills in list order and drops a disabled one', async () => {
    const t = c.setup();
    save(t.target, ['b', 'c', 'a']);
    await t.run();
    expect(firstSkills()).toEqual(ORDERED);
  });
  it('with no selection the request has no skills', async () => {
    const t = c.setup();
    await t.run();
    expect(backend.calls.length).toBeGreaterThan(0);
    expect(backend.calls[0]?.req).not.toHaveProperty('skills');
  });
});
