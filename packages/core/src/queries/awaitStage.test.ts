// await.stage (V2-T08, ST-08): settles on a delayed change (fake latency), times out, answers the same after a restart.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AwaitStagePayloadSchema, AwaitStageResultSchema, querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './awaitStage';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
const ctx = (pid: string | null = 'p') => {
  const engine = { get: () => ({ current: (id: string) => (id === 'p' ? { root: '', db: { sqlite: db } } : undefined) }) } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 7, engine, ...(pid === null ? {} : { projectId: pid }) } as Parameters<typeof query.handle>[0];
};
const ask = (timeoutMs: number, extra: object = {}) =>
  query.handle(ctx(), AwaitStagePayloadSchema.parse({ subject: { type: 'scene', id: 's1' }, stage: 'scene', timeoutMs, ...extra }));
const set = (status: string): void =>
  void db.prepare('INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at) VALUES (?,?,?,?,?,?,1) ON CONFLICT(id) DO UPDATE SET status = excluded.status').run('r1', 'p', 'scene', 's1', 'scene', status);

beforeEach(() => {
  vi.useFakeTimers();
  db = new Database(':memory:');
  db.exec(SQL);
  db.pragma('foreign_keys = OFF');
});
afterEach(() => {
  vi.useRealTimers();
  db.close();
});

describe('await.stage', () => {
  it('is discovered with a contract and bounds the timeout', () => {
    expect(discoverQueries().get('await.stage')?.stream).toBe('project');
    expect(querySchemas['await.stage']).toBeDefined();
    expect(() => AwaitStagePayloadSchema.parse({ subject: { type: 'scene', id: 's' }, stage: 'x', timeoutMs: 600_000 })).toThrow();
  });
  it('refuses when no film is open', async () => {
    await expect(query.handle(ctx(null), AwaitStagePayloadSchema.parse({ subject: { type: 'scene', id: 's' }, stage: 'x', timeoutMs: 5 }))).rejects.toThrow(/No film is open/);
  });
  it('answers at once when already settled', async () => {
    set('confirmed');
    expect(await ask(1000)).toEqual({ status: 'confirmed' });
  });
  it('waits through generating and resolves when the stage settles (fake latency)', async () => {
    set('generating');
    const p = ask(5000);
    await vi.advanceTimersByTimeAsync(1000);
    set('needs_review');
    await vi.advanceTimersByTimeAsync(300);
    expect(AwaitStageResultSchema.parse(await p)).toEqual({ status: 'needs_review' });
  });
  it('times out when nothing happens', async () => {
    set('generating');
    const p = ask(1000);
    await vi.advanceTimersByTimeAsync(1100);
    expect(await p).toEqual({ status: 'timeout' });
  });
  it('waits for a record that does not exist yet, and honours until', async () => {
    const p = ask(2000, { until: ['generating'] });
    await vi.advanceTimersByTimeAsync(500);
    set('generating');
    await vi.advanceTimersByTimeAsync(300);
    expect(await p).toEqual({ status: 'generating' });
  });
  it('is stateless: a fresh handler call after a restart reads the same ledger', async () => {
    set('failed');
    expect(await ask(100)).toEqual({ status: 'failed' });
    expect(await ask(100)).toEqual({ status: 'failed' });
  });
});
