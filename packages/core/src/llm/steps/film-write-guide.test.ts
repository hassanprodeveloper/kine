// film.writeGuide (S18-T03, DL-97 (4)): fake backend only, no live Claude call.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { FilmBrief } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { StreamHub } from '../../events/stream-hub';
import type { Paths, Timers } from '../../host/ports';
import { hook as scriptNode } from '../../project/hooks/script-node';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { createFakeBackend, fakeError, type FakeBackend } from '../backends/fake';
import type { LlmBackend } from '../backend';
import { createStepRunner } from '../runner';
import { attachFilmGuide, type FilmGuideListener } from '../triggers/film-guide.module';
import { buildStepRegistry, discoverSteps } from './registry';
import { guideIssues, step } from './film-write-guide';
import valid from './__fixtures__/film-write-guide.json';

const migrations = resolve(__dirname, '../../../../../migrations');
const timers: Timers = { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) };
const brief: FilmBrief = { type: 'drama', style: 'noir', aspectRatio: '16:9', tone: ['dark'], length: 'short' };

let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let listener: FilmGuideListener;
let errors: unknown[];

function boot(backend: () => LlmBackend): void {
  const runner = createStepRunner({ backend, steps: buildStepRegistry({ './film-write-guide.ts': { step } }), clock: { now: () => 9_000_000 }, timers });
  listener = attachFilmGuide({ projects: svc, runner, now: () => 9_000_000, onError: (e) => void errors.push(e) });
}
const open = (): void => {
  project = svc.open(svc.create({ name: 'Rain Check', root: join(dir, 'projects'), brief }).id);
};
const backendWith = (...script: Parameters<FakeBackend['push']>): FakeBackend => createFakeBackend({ script });
const revs = () => project.db.sqlite.prepare('SELECT source FROM guide_rev ORDER BY rowid').all() as { source: string }[];
const guideMd = () => readFileSync(join(project.root, 'context/guide.md'), 'utf8');
const sections = (extra = '') => ['Film', 'Visual style', 'Writing scripts', 'Prompting characters', 'Prompting scenes and shots', 'Do not'].map((h) => `## ${h}\n\ntext\n`).join('\n') + extra;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-guide-llm-'));
  errors = [];
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => 9_000_000 },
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

describe('film.writeGuide step', () => {
  it('is discovered with the plan settings and carries the brief, fragments and guide in its context', async () => {
    expect(discoverSteps().get('film.writeGuide')).toMatchObject({ effort: 'medium', maxTurns: 3, requires: {} });
    const ctx = await step.buildContext({ name: 'N', brief, typeFragment: 'TF', styleFragment: 'SF', guide: 'CURRENT', rev: 1 }, { projectRoot: '/x' });
    expect(ctx.user).toMatch(/TF/);
    expect(ctx.user).toMatch(/SF/);
    expect(ctx.user).toMatch(/CURRENT/);
  });

  it('guideIssues: the recorded output is valid; a missing heading and 900 words are not', () => {
    expect(guideIssues(valid.markdown)).toEqual([]);
    expect(guideIssues(sections().replace('## Do not', '## Dont'))[0]).toMatch(/Do not/);
    expect(guideIssues(sections(Array(900).fill('w').join(' ')))[0]).toMatch(/900|words/);
  });
});

describe('film guide trigger (fake backend)', () => {
  it('a valid output becomes rev 2, source llm, and guide.md', async () => {
    boot(() => backendWith({ kind: 'ok', output: valid }));
    open();
    expect(revs().map((r) => r.source)).toEqual(['template']);
    await listener.idle();
    expect(errors).toEqual([]);
    expect(revs().map((r) => r.source)).toEqual(['template', 'llm']);
    expect(guideMd()).toContain('hard single-source key light');
  });

  it('a missing heading, twice, is an invalid output: the template stays', async () => {
    const bad = { markdown: sections().replace('## Do not', '## Dont') };
    boot(() => backendWith({ kind: 'ok', output: bad, session: 's' }, { kind: 'ok', output: bad, session: 's' }));
    open();
    const before = guideMd();
    await listener.idle();
    expect(revs().map((r) => r.source)).toEqual(['template']);
    expect(guideMd()).toBe(before);
    expect(project.db.sqlite.prepare("SELECT state_reason_json AS r FROM node WHERE idem_key = 'film:root'").get()).toMatchObject({ r: expect.stringContaining('llm_invalid_output') });
  });

  it('900 words is an invalid output: the template stays', async () => {
    const big = { markdown: sections(Array(900).fill('w').join(' ')) };
    boot(() => backendWith({ kind: 'ok', output: big, session: 's' }, { kind: 'ok', output: big, session: 's' }));
    open();
    await listener.idle();
    expect(revs().map((r) => r.source)).toEqual(['template']);
  });

  it('backend unavailable: the template stays and nothing throws', async () => {
    boot(() => backendWith({ kind: 'error', error: fakeError('llm_signed_out') }));
    expect(() => open()).not.toThrow();
    await listener.idle();
    expect(errors).toEqual([]);
    expect(revs().map((r) => r.source)).toEqual(['template']);
  });

  it('is idempotent per guide rev and reruns after a brief update', async () => {
    const backend = backendWith({ kind: 'ok', output: valid }, { kind: 'ok', output: valid });
    boot(() => backend);
    open();
    await listener.idle();
    // a re-open event for the same project must not queue a second run for rev 2 (source llm)
    expect(backend.calls.filter((c) => c.method === 'run')).toHaveLength(1);
    const { command } = await import('../../commands/film/update-brief');
    command.handle({ client: { id: 'c', permissions: [] }, now: 9_000_001, projectId: project.id, engine: { get: () => svc } as never }, { brief: { ...brief, style: 'anime' }, applyStyle: false });
    await listener.idle();
    expect(errors).toEqual([]);
    expect(revs().map((r) => r.source)).toEqual(['template', 'llm', 'template', 'llm']);
    expect(backend.calls.filter((c) => c.method === 'run')).toHaveLength(2);
  });
});
