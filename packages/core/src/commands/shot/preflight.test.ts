// shot.preflight (V17-T08): manifest rules, prompt lint, prompt too long; free: no fetch, no LLM run, no write.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShotPreflightResultSchema } from '@kine/schema';
import { createCatalog } from '../../catalog';
import type { EngineContext } from '../../modules';
import { manifest as seedance } from '../../providers/byteplus/models/seedance-2-5';
import { discoverCommands } from '../registry';
import * as mod from './preflight';

const DIR = resolve(__dirname, '../../../../../migrations/project');
const SHOT = '01JABCDEFGHJKMNPQRSTVWXYZ0';
let db: InstanceType<typeof Database>;
const fetchSpy = vi.fn(() => {
  throw new Error('fetch must not be called');
});
const runner = { start: vi.fn(() => { throw new Error('LLM runner must not be called'); }) };

const run = (shotId: string = SHOT) => {
  const catalog = createCatalog({ a: { manifest: seedance } });
  const engine = {
    has: (k: string) => k === 'credentials',
    get: (k: string) => {
      if (k === 'projects') return { current: (id: string) => (id === 'p' ? { root: '/x', db: { sqlite: db } } : undefined) };
      if (k === 'catalog') return catalog;
      if (k === 'credentials') return { list: () => [{ provider: 'byteplus', kind: 'api_key', status: 'valid' }] };
      if (k === 'llmRunner') return runner;
      return { get: (key: string) => (key === 'defaults' ? { videoModel: null } : []) };
    },
  } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, projectId: 'p', engine } as Parameters<typeof mod.command.handle>[0];
  return ShotPreflightResultSchema.parse(mod.command.handle(ctx, { shotId })).issues;
};
const writes = (): number[] => ['llm_run', 'job', 'take', 'card'].map((t) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
const setShot = (sql: string, ...args: unknown[]): void => void db.prepare(`UPDATE shot SET ${sql} WHERE id = '${SHOT}'`).run(...args);

beforeEach(() => {
  vi.stubGlobal('fetch', fetchSpy);
  db = new Database(':memory:');
  for (const f of readdirSync(DIR).filter((n) => n.endsWith('.sql')).sort()) db.exec(readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''));
  db.pragma('foreign_keys = OFF');
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Film','film',3,1,1)").run();
  db.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','S001_a')").run();
  db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,?,?)").run(
    SHOT, 's', 'a', 'SH01', 5, JSON.stringify({ subjectAction: 'Ana lights a lantern.', shotSize: 'MS' }),
  );
});
afterEach(() => {
  db.close();
  vi.unstubAllGlobals();
  fetchSpy.mockClear();
  runner.start.mockClear();
});

describe('shot.preflight', () => {
  it('is registered with safe meta', () => {
    expect(discoverCommands().get('shot.preflight')?.stream).toBe('project');
    expect(mod.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });

  it('returns [] for a clean shot, with no fetch, no runner call and no write', () => {
    const before = writes();
    expect(run()).toEqual([]);
    expect(writes()).toEqual(before);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(runner.start).not.toHaveBeenCalled();
  });

  it('blocks a duration the model does not allow', () => {
    setShot('duration_sec = 99');
    expect(run().some((i) => i.severity === 'block')).toBe(true);
  });

  it('warns lint.vague_word for a vague prompt (override verbatim)', () => {
    setShot('prompt_override = ?', 'A beautiful fox runs across the snow');
    const got = run().filter((i) => i.ruleId === 'lint.vague_word');
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((i) => i.severity === 'warn')).toBe(true);
  });

  it('turns a too-long prompt into one prompt.too_long block', () => {
    setShot('prompt_override = ?', 'word '.repeat(20000));
    const got = run().filter((i) => i.ruleId === 'prompt.too_long');
    expect(got).toHaveLength(1);
    expect(got[0]?.severity).toBe('block');
  });

  it('refuses an unknown shot', () => {
    expect(() => run('01JZZZZZZZZZZZZZZZZZZZZZZZ')).toThrow(/unknown shot/);
  });
});
