// FB3-T03: the bounded journal transcript (spec 18 §5 "replay backends").
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { StreamHub } from '../../events/stream-hub';
import type { Paths, Timers } from '../../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { appendTurn } from './journal';
import { SUMMARY_HEADING } from './summary';
import { TRANSCRIPT_HEADING, buildTranscript } from './transcript';

const migrations = resolve(__dirname, '../../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let p: OpenProject;
let t: number;

beforeEach(() => {
  t = 1000;
  dir = mkdtempSync(join(tmpdir(), 'kine-transcript-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => t },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
  p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const add = (step: string, content: unknown, role: 'user' | 'assistant' = 'assistant'): void => {
  t += 1;
  p.tx((tx) => appendTurn(tx, p, { sessionId: null, runId: null, step, role, content, now: t }));
};
const size = (s: string): number => Buffer.byteLength(s, 'utf8');

describe('buildTranscript', () => {
  it('lists turns newest first and skips failed and brain.* turns', () => {
    add('a.one', { output: { v: 1 } });
    add('a.bad', { error: { code: 'x' } });
    add('brain.switch', { output: 'no' });
    add('a.two', { output: { v: 2 } });
    const text = buildTranscript(p, { budgetBytes: 100_000 });
    expect(text.startsWith(TRANSCRIPT_HEADING)).toBe(true);
    expect(text.indexOf('## a.two')).toBeLessThan(text.indexOf('## a.one'));
    expect(text).toContain('{"v":2}');
    expect(text).not.toContain('a.bad');
    expect(text).not.toContain('brain.switch');
  });

  it('a budget for two of three turns keeps the two newest', () => {
    add('s.1', { output: { v: 'aaaa' } });
    add('s.2', { output: { v: 'bbbb' } });
    add('s.3', { output: { v: 'cccc' } });
    const two = buildTranscript(p, { budgetBytes: 100_000 }).split('\n\n').slice(0, 3).join('\n\n');
    const text = buildTranscript(p, { budgetBytes: size(two) });
    expect(text).toBe(two);
    expect(text).toContain('## s.3');
    expect(text).toContain('## s.2');
    expect(text).not.toContain('## s.1');
  });

  it('budget 0 gives an empty string', () => {
    add('s.1', { output: 1 });
    expect(buildTranscript(p, { budgetBytes: 0 })).toBe('');
  });

  it('a null budget gives the journal summary', () => {
    add('s.1', { output: { v: 1 } });
    const text = buildTranscript(p, { budgetBytes: null });
    expect(text.startsWith(SUMMARY_HEADING)).toBe(true);
    expect(text).toContain('- s.1: {"v":1}');
  });

  it('never exceeds the budget in UTF-8 bytes', () => {
    add('s.1', { output: { v: '日本語日本語日本語' } });
    add('s.2', { output: { v: 'ééééééé' } });
    const full = buildTranscript(p, { budgetBytes: 100_000 });
    for (let b = 0; b <= size(full); b += 3) expect(size(buildTranscript(p, { budgetBytes: b }))).toBeLessThanOrEqual(b);
  });
});
