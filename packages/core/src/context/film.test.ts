// Film context (08 §8): atomic film.md + history/NNN.md + film_context_rev rows; markdown from an extraction.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ScriptExtractOutput } from '@kine/schema';
import { openAppDb, type AppDb } from '../app/db';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { buildFilmMarkdown, writeFilmContext } from './film';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
const now = 9_000_000;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-film-'));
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
  project = svc.open(svc.create({ name: 'Film', root: join(dir, 'projects') }).id);
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const revs = () => project.db.sqlite.prepare('SELECT * FROM film_context_rev ORDER BY rel_path').all() as { id: string; rel_path: string; source: string; created_at: number }[];

describe('buildFilmMarkdown with a brief (DL-97 (5))', () => {
  const out = { scenes: [], subjects: [] } as unknown as ScriptExtractOutput;
  it('fills Logline & world and Visual style from the brief', () => {
    const md = buildFilmMarkdown(out, { description: 'A rainy night.', type: 'drama', style: 'noir', aspectRatio: '16:9', tone: ['dark'], length: 'short' });
    const [, logline, style] = md.split(/^## /m).slice(0, 3);
    expect(logline).toContain('A rainy night.');
    expect(logline).toContain('Drama');
    expect(style).toContain('Film noir');
    expect(logline).not.toContain('_Not set yet._');
    expect(style).not.toContain('_Not set yet._');
  });
  it('keeps "not set" without a brief', () => {
    expect(buildFilmMarkdown(out)).toContain('## Visual style\n\n_Not set yet._');
  });
});

describe('writeFilmContext', () => {
  it('writes film.md and history/001.md with one llm revision row', () => {
    const r = writeFilmContext(project, '# Film\n\nv1\n', 'llm', now);
    expect(r).toEqual({ rev: 1, relPath: 'context/history/001.md' });
    expect(readFileSync(join(project.root, 'context/film.md'), 'utf8')).toBe('# Film\n\nv1\n');
    expect(readFileSync(join(project.root, 'context/history/001.md'), 'utf8')).toBe('# Film\n\nv1\n');
    expect(revs()).toEqual([{ id: expect.stringMatching(/^[0-9A-HJKMNP-TV-Z]{26}$/), rel_path: 'context/history/001.md', source: 'llm', created_at: now }]);
  });

  it('numbers the next revision 002 and keeps the first in history', () => {
    writeFilmContext(project, 'one', 'llm');
    const r = writeFilmContext(project, 'two', 'user');
    expect(r.rev).toBe(2);
    expect(readFileSync(join(project.root, 'context/film.md'), 'utf8')).toBe('two');
    expect(readFileSync(join(project.root, 'context/history/001.md'), 'utf8')).toBe('one');
    expect(revs().map((x) => [x.rel_path, x.source])).toEqual([
      ['context/history/001.md', 'llm'],
      ['context/history/002.md', 'user'],
    ]);
  });

  it('leaves no row when the transaction around it rolls back', () => {
    expect(() =>
      project.tx(() => {
        writeFilmContext(project, 'x', 'llm');
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(revs()).toEqual([]);
  });
});

describe('buildFilmMarkdown', () => {
  const out: ScriptExtractOutput = {
    scenes: [
      { number: 1, slugline: 'INT. LAB - DAY', summary: 'Mara finds the cube.', characters: ['MARA'], location: 'LAB', estDurationSec: 40, dialogue: [{ speaker: 'MARA', text: 'Hello', parenthetical: null }] },
      { number: 2, slugline: null, summary: null, characters: [], location: null, estDurationSec: null, dialogue: [] },
    ],
    subjects: [
      { kind: 'character', name: 'MARA', role: 'scientist', ageRange: '30s', look: null, personality: null, voiceDescription: null, firstSceneNumber: 1 },
      { kind: 'location', name: 'LAB', role: null, ageRange: null, look: 'white tiles', personality: null, voiceDescription: null, firstSceneNumber: 1 },
    ],
  };

  it('has the 08 §8 sections, one scene line per scene and one cast line per subject, and never invents', () => {
    const md = buildFilmMarkdown(out);
    for (const h of ['## Logline & world', '## Visual style', '## Cast & things', '## Continuity rules', '## Scenes', '## Lessons']) expect(md).toContain(h);
    expect(md).toContain('- S001 INT. LAB - DAY: Mara finds the cube. (about 40 s)');
    expect(md).toContain('- S002 (slugline missing)');
    expect(md).toContain('- MARA (character): scientist; age 30s');
    expect(md).toContain('- LAB (location): look white tiles');
    expect(md).not.toContain('null');
  });

  it('keeps the dialogue out of film.md', () => {
    expect(buildFilmMarkdown(out)).not.toContain('Hello');
  });
});
