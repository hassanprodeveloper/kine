// 16 §10 history budget as a core query benchmark: 10,000 seeded items, first page < 200 ms (fake-free wall clock,
// median of several runs on an in-memory migrated db), every filter, and a walk to the last page without gaps.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import type { HandlerCtx } from '../commands/define';
import { seedStudioHistory, seedTakeId } from '../../../../tooling/seed/studio';
import { query } from './studio-history';

const DIR = resolve(__dirname, '../../../../migrations/project');
const N = 10_000;
const BUDGET_MS = 200;
let db: InstanceType<typeof Database>;
beforeAll(() => {
  db = new Database(':memory:');
  db.exec(
    readdirSync(DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort()
      .map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''))
      .join('\n'),
  );
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Studio','_studio',1,1,1)").run();
  seedStudioHistory(db as never, N);
});
afterAll(() => db.close());

const ctx = (): HandlerCtx => {
  const open = { readOnly: false, db: { sqlite: db } };
  return { client: { id: 'c', permissions: [] }, now: 9, engine: { get: () => ({ current: () => open }) } as unknown as EngineContext, projectId: 'p' } as unknown as HandlerCtx;
};
type R = { items: { takeId: string }[]; total: number; nextCursor: string | null };
const page = (p: { type: 'all' | 'image' | 'video'; favorites: boolean; limit: number; cursor?: string }): R => query.handle(ctx(), p) as R;
const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
function time(p: Parameters<typeof page>[0]): number {
  const runs: number[] = [];
  for (let i = 0; i < 7; i++) {
    const s = performance.now();
    page(p);
    runs.push(performance.now() - s);
  }
  return median(runs);
}

describe('studio.history budget (16 §10)', () => {
  it('seeds 10,000 items', () => {
    expect(page({ type: 'all', favorites: false, limit: 1 }).total).toBe(N);
  });
  it.each([
    ['all', false],
    ['image', false],
    ['video', false],
    ['all', true],
    ['image', true],
  ] as const)('first page (%s, favorites %s) under 200 ms', (type, favorites) => {
    const ms = time({ type, favorites, limit: 50 });
    console.log(`studio.history first page ${type}/${favorites ? 'fav' : 'any'}: ${ms.toFixed(1)} ms (budget ${BUDGET_MS})`);
    expect(ms).toBeLessThan(BUDGET_MS);
  });
  it('a deep page stays under budget and the walk loses no item', () => {
    let cursor: string | undefined;
    let seen = 0;
    let first = '';
    let worst = 0;
    do {
      const s = performance.now();
      const r = page({ type: 'all', favorites: false, limit: 500, ...(cursor ? { cursor } : {}) });
      worst = Math.max(worst, performance.now() - s);
      if (seen === 0) first = r.items[0]!.takeId;
      seen += r.items.length;
      cursor = r.nextCursor ?? undefined;
    } while (cursor !== undefined);
    expect(seen).toBe(N);
    expect(first).toBe(seedTakeId(N - 1));
    expect(worst).toBeLessThan(BUDGET_MS);
  });
});
