// filmPreamble (S18-T05, DL-97 (5)) and the rule that every film step gets it from the runner.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { FilmBrief } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { writeFilmContext } from '../../context/film';
import { StreamHub } from '../../events/stream-hub';
import { writeGuide } from '../../film/guide';
import type { Paths, Timers } from '../../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { createFakeBackend } from '../backends/fake';
import { createStepRunner } from '../runner';
import { buildStepRegistry, discoverSteps } from '../steps/registry';
import type { AnyStep } from '../steps/define';
import { ensureNode } from '../../domain/node';
import * as z from 'zod';
import { COMMON_INPUTS } from '../../project/preferences';
import { filmPreamble, FILM_GUIDE_INSTRUCTION } from './film-context';

const migrations = resolve(__dirname, '../../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const brief: FilmBrief = { type: 'drama', style: 'noir', aspectRatio: '16:9', tone: ['dark'], length: 'short' };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;

function make(withBrief: boolean): OpenProject {
  return svc.open(svc.create({ name: 'Rain Check', root: join(dir, 'projects'), ...(withBrief ? { brief } : {}) }).id);
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-preamble-'));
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

describe('filmPreamble', () => {
  it('is empty for a film without guide, film.md, style and stored preferences', () => {
    const p = make(false);
    expect(filmPreamble(p)).toContain('# Film preferences'); // a new film stores its common fields (V3-T01)
    p.db.sqlite.prepare("UPDATE project SET preferences_json = '{}'").run();
    expect(filmPreamble(p)).toBe('');
  });

  it('carries the film preferences block after the guide with every field label (V3-T01, SL-02)', () => {
    const p = make(true);
    writeGuide(p, 'GUIDE-MARK', 'llm');
    const text = filmPreamble(p);
    expect(text.indexOf('GUIDE-MARK')).toBeLessThan(text.indexOf('# Film preferences'));
    for (const i of COMMON_INPUTS) expect(text).toContain(i.label);
    expect(text).toContain('Length (seconds): not set');
  });

  it('adds the benchmark block after the preferences only when set (V3-T06, SL-05)', () => {
    const p = make(true);
    expect(filmPreamble(p)).not.toContain('# Benchmark');
    p.db.sqlite.prepare('UPDATE project SET benchmark_json = ?').run(JSON.stringify({ learn: 'slow pans', avoid: '' }));
    const text = filmPreamble(p);
    expect(text.indexOf('# Film preferences')).toBeLessThan(text.indexOf('# Benchmark'));
    expect(text).toContain('Learn: slow pans');
    expect(text).not.toContain('Do not take:');
    expect(text).toContain('References teach film grammar only; never copy their story, characters or images.');
    p.db.sqlite.prepare('UPDATE project SET benchmark_json = ?').run(JSON.stringify({ learn: '', avoid: 'logos' }));
    expect(filmPreamble(p)).toContain('Do not take: logos');
    p.db.sqlite.prepare('UPDATE project SET benchmark_json = NULL').run();
    expect(filmPreamble(p)).not.toContain('# Benchmark');
  });

  it('adds the lessons block after the guide only when lessons are given', () => {
    const p = make(true);
    writeGuide(p, 'GUIDE-MARK', 'llm');
    const text = filmPreamble(p, { lessons: ['LESSON-A'] });
    expect(text.indexOf('GUIDE-MARK')).toBeLessThan(text.indexOf('# Lessons for this generation'));
    expect(text).toContain('- LESSON-A');
    expect(filmPreamble(p, { lessons: [] })).not.toContain('Lessons for this generation');
  });

  it('carries the guide, film.md, the style block and the instruction', () => {
    const p = make(true);
    writeFilmContext(p, '# Film context\n\nNOTES-MARK\n', 'llm');
    const text = filmPreamble(p);
    expect(text).toContain('## Visual style');
    expect(text).toContain('NOTES-MARK');
    expect(text).toContain('Style: lens');
    expect(text.endsWith(FILM_GUIDE_INSTRUCTION)).toBe(true);
  });

  it('uses the scene override in the style block when a scene id is given', () => {
    const p = make(true);
    p.db.sqlite.prepare("INSERT INTO scene (id, order_key, folder_name, slugline, style_override_json) VALUES ('sc1','a','S001','x','{\"palette\":\"OVERRIDE-PALETTE\"}')").run();
    expect(filmPreamble(p, { sceneId: 'sc1' })).toContain('OVERRIDE-PALETTE');
    expect(filmPreamble(p)).not.toContain('OVERRIDE-PALETTE');
  });

  it('film.md alone still yields a preamble', () => {
    const p = make(false);
    writeFilmContext(p, 'ONLY-FILM-MD', 'llm');
    expect(filmPreamble(p)).toContain('ONLY-FILM-MD');
  });

  it('a guide written later is picked up', () => {
    const p = make(false);
    writeGuide(p, '## Visual style\n\nx', 'user');
    expect(filmPreamble(p)).toContain('## Visual style');
  });
});

describe('filmPreamble golden (FB2-T01)', () => {
  it('returns exactly the committed text for a fully seeded film', () => {
    const p = make(true);
    writeGuide(p, 'GUIDE-GOLDEN', 'llm');
    writeFilmContext(p, 'NOTES-GOLDEN', 'llm');
    p.db.sqlite.prepare('UPDATE project SET benchmark_json = ?').run(JSON.stringify({ learn: 'slow pans', avoid: 'logos' }));
    p.db.sqlite.prepare("INSERT INTO scene (id, order_key, folder_name, slugline, style_override_json) VALUES ('sc1','a','S001','x','{\"palette\":\"OVERRIDE-PALETTE\"}')").run();
    const text = filmPreamble(p, { sceneId: 'sc1', lessons: ['a', 'b'] });
    const golden = join(__dirname, '__fixtures__/preamble-golden.txt');
    expect(text).toBe(readFileSync(golden, 'utf8'));
  });
});

describe('step scopes', () => {
  it('every registered step declares a scope; studio.refinePrompt is studio, the rest film', () => {
    const steps = discoverSteps().list();
    for (const s of steps) expect(['film', 'studio', 'app']).toContain(s.scope);
    expect(steps.find((s) => s.id === 'studio.refinePrompt')?.scope).toBe('studio');
    expect(steps.filter((s) => s.scope === 'film').map((s) => s.id).sort()).toEqual(['film.writeGuide', 'filmContext.update', 'script.extract', 'scene.splitShots', 'sheet.writePrompt', 'scene.edit', 'sheet.inspect', 'take.analyzeIssue', 'take.review', 'sound.plan', 'director.review', 'take.revise', 'lesson.propose', 'look.derive', 'shot.writePrompts', 'shot.fixIssues', 'scene.bible', 'scene.plan', 'idea.expand', 'script.write', 'preflight.check', 'content.rewrite', 'take.endState', 'script.review', 'treatment.write'].sort());
  });

  it('the runner-assembled prompt of each film step holds the guide; other scopes get none', async () => {
    const p = make(true);
    const backend = createFakeBackend({ script: [] });
    const real = discoverSteps().list();
    const probes = real.map((s) => ({ ...s, input: z.any(), output: z.any(), buildContext: () => ({ user: 'STEP-CONTEXT' }), requires: {}, postValidate: undefined, onSuccess: undefined }) as unknown as AnyStep);
    const runner = createStepRunner({
      backend: () => backend,
      steps: buildStepRegistry(Object.fromEntries(probes.map((s, i) => [`./${i}.ts`, { step: s }]))),
      clock: { now: () => 9_000_000 },
      timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
    });
    for (const s of probes) {
      backend.push({ kind: 'ok', output: {} });
      const nodeId = p.tx((tx) => ensureNode(tx, { now: 9_000_000, emit: (i) => p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: s.id, x: 0, y: 0 }).nodeId);
      await runner.runStep({ project: p }, { stepId: s.id, nodeId, input: {} });
      const user = backend.calls[backend.calls.length - 1]?.req?.user ?? '';
      if (s.scope === 'film') {
        expect(user, s.id).toContain('## Visual style');
        expect(user, s.id).toContain('# Film preferences');
        expect(user, s.id).toContain(FILM_GUIDE_INSTRUCTION);
        expect(user.endsWith('STEP-CONTEXT'), s.id).toBe(true);
      } else {
        expect(user, s.id).toBe('STEP-CONTEXT');
      }
    }
    expect(backend.calls.length).toBe(probes.length);
    // V13-T16: ~350 ms per runStep x 10 steps plus project setup; 4-7 s under gate load, so 15 s (not the 5 s default).
  }, 15000);
});
