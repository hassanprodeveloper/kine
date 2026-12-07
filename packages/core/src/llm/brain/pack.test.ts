import type { FilmBrief } from '@kine/schema';
// filmPreamble (S18-T05, DL-97 (5)) and the rule that every film step gets it from the runner.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { writeFilmContext } from '../../context/film';
import { StreamHub } from '../../events/stream-hub';
import { writeGuide } from '../../film/guide';
import type { Paths, Timers } from '../../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';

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










import { buildPack } from './pack';
import { STANDING_RULES } from './standing-rules';
import { FILM_GUIDE_INSTRUCTION, filmContextParts } from '../context/film-context';

const ROLE = "You execute one step at a time for Kine, an AI film studio; Kine chooses the step; return only the JSON for the step's schema; never invent names, locations or attributes; never change the film's style";
const ids = (p: OpenProject): string[] => buildPack(p).parts.map((x) => x.id);
const hashes = (p: OpenProject): Record<string, string> => Object.fromEntries(buildPack(p).parts.map((x) => [x.id, x.hash]));

function seeded(): OpenProject {
  const p = make(true);
  writeGuide(p, 'GUIDE-MARK', 'llm');
  writeFilmContext(p, 'NOTES-MARK', 'llm');
  p.db.sqlite.prepare('UPDATE project SET benchmark_json = ?').run(JSON.stringify({ learn: 'slow pans', avoid: 'logos' }));
  return p;
}

describe('standing rules', () => {
  it('holds the role sentence and the guide instruction, names no vendor', () => {
    expect(STANDING_RULES).toContain(ROLE);
    expect(STANDING_RULES).toContain(FILM_GUIDE_INSTRUCTION);
    expect(STANDING_RULES).toContain('idea, treatment, script, scenes, shots, takes, edit');
    expect(STANDING_RULES.toLowerCase()).not.toMatch(/claude|anthropic|openai/);
  });
});

describe('buildPack', () => {
  it('orders rules, guide, preferences, benchmark, filmMd, style, profile; no lessons', () => {
    const p = seeded();
    p.db.sqlite.prepare("INSERT INTO lesson (id, text, status) VALUES ('l1','LESSON-MARK','approved')").run();
    const pack = buildPack(p);
    expect(pack.parts.map((x) => x.id)).toEqual(['rules', 'guide', 'preferences', 'benchmark', 'filmMd', 'style', 'profile']);
    expect(pack.text).not.toContain('LESSON-MARK');
    expect(pack.text).not.toContain('Lessons for this generation');
    expect(pack.text).toContain('Video type: ');
    expect(pack.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('gives the same hash twice', () => {
    const p = seeded();
    expect(buildPack(p)).toEqual(buildPack(p));
  });

  it('a change to each part changes hash and exactly the matching part hash', () => {
    const edits: [string, (p: OpenProject) => void][] = [
      ['guide', (p) => writeGuide(p, 'GUIDE-2', 'user')],
      ['filmMd', (p) => writeFilmContext(p, 'NOTES-2', 'user')],
      ['style', (p) => p.db.sqlite.prepare('UPDATE project SET style_json = ?').run(JSON.stringify({ palette: 'NEW-PALETTE' }))],
      ['preferences', (p) => p.db.sqlite.prepare('UPDATE project SET preferences_json = ?').run(JSON.stringify({ fields: { language: 'French' }, custom: [], profileOverrides: {} }))],
      ['benchmark', (p) => p.db.sqlite.prepare('UPDATE project SET benchmark_json = ?').run(JSON.stringify({ learn: 'fast cuts', avoid: '' }))],
      ['profile', (p) => p.db.sqlite.prepare("UPDATE project SET video_type = 'music_video'").run()],
    ];
    for (const [id, edit] of edits) {
      const p = seeded();
      const before = buildPack(p);
      const h0 = hashes(p);
      edit(p);
      const after = buildPack(p);
      expect(after.hash, id).not.toBe(before.hash);
      const h1 = hashes(p);
      const changed = Object.keys({ ...h0, ...h1 }).filter((k) => h0[k] !== h1[k]);
      // the video type also feeds the preferences block label, so profile edits may move both
      if (id === 'profile') expect(changed).toContain('profile');
      else expect(changed, id).toEqual([id]);
    }
  });

  it('a lesson, a treatment or a scene style override leaves the hash unchanged', () => {
    const p = seeded();
    const before = buildPack(p).hash;
    p.db.sqlite.prepare("INSERT INTO lesson (id, text, status) VALUES ('l1','x','approved')").run();
    p.db.sqlite.prepare("INSERT INTO scene (id, order_key, folder_name, slugline, style_override_json) VALUES ('sc1','a','S001','x','{\"palette\":\"OVERRIDE\"}')").run();
    expect(buildPack(p).hash).toBe(before);
    expect(buildPack(p).text).not.toContain('OVERRIDE');
  });

  it('a film with nothing set gives rules + profile only', () => {
    const p = make(false);
    p.db.sqlite.prepare("UPDATE project SET preferences_json = '{}', style_json = '{}', benchmark_json = NULL").run();
    expect(ids(p)).toEqual(['rules', 'profile']);
    expect(buildPack(p).text).toBe(`${STANDING_RULES}\n\n${filmContextParts(p).profileSummary}`);
  });
});
