import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { FilmBrief } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type ProjectService } from '../project/service';
import { readGuide, writeGuide } from './guide';
import { GUIDE_HEADINGS } from './guide-template';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const brief: FilmBrief = { type: 'drama', style: 'noir', aspectRatio: '16:9', tone: ['dark'], length: 'short' };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-guide-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => 5 },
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

const rows = (p: { db: { sqlite: { prepare(s: string): { all(): unknown[] } } } }): unknown[] => p.db.sqlite.prepare('SELECT source FROM guide_rev ORDER BY created_at, rowid').all();

describe('film guide files (DL-97)', () => {
  it('create with a brief writes rev 1 (template) with the six headings', () => {
    const p = svc.open(svc.create({ name: 'Film', root: join(dir, 'f'), brief }).id);
    const md = readGuide(p) ?? '';
    for (const h of GUIDE_HEADINGS) expect(md).toContain(`## ${h}`);
    expect(existsSync(join(p.root, 'context/guide-history/001.md'))).toBe(true);
    expect(rows(p)).toEqual([{ source: 'template' }]);
  });
  it('create without a brief writes no guide', () => {
    const p = svc.open(svc.create({ name: 'Film', root: join(dir, 'f') }).id);
    expect(readGuide(p)).toBeUndefined();
    expect(rows(p)).toEqual([]);
  });
  it('writeGuide adds rev 2 and updates guide.md', () => {
    const p = svc.open(svc.create({ name: 'Film', root: join(dir, 'f'), brief }).id);
    expect(writeGuide(p, 'new', 'user', 9).rev).toBe(2);
    expect(readFileSync(join(p.root, 'context/guide.md'), 'utf8')).toBe('new');
    expect(existsSync(join(p.root, 'context/guide-history/002.md'))).toBe(true);
  });
  it('a failed write leaves no row', () => {
    const p = svc.open(svc.create({ name: 'Film', root: join(dir, 'f'), brief }).id);
    expect(() => p.tx(() => { writeGuide(p, 'x', 'user', 9); throw new Error('boom'); })).toThrow('boom');
    expect(rows(p)).toEqual([{ source: 'template' }]);
    expect(() => writeGuide(p, 'x', 'bogus' as never, 9)).toThrow();
    expect(rows(p)).toHaveLength(1);
  });
});
