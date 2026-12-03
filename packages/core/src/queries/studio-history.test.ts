// studio.history (H11/H12/H17): filters combine, filtered count, newest-first paging, favorite flag.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type * as z from 'zod';
import type { StudioHistoryResultSchema } from '@kine/schema';
import type { EngineContext } from '../modules';
import { command } from '../commands/studio/favorite';
import type { HandlerCtx } from '../commands/define';
import { discoverQueries } from './registry';
import { query } from './studio-history';

type StudioHistoryResult = z.output<typeof StudioHistoryResultSchema>;
const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''))
  .join('\n');
const id = (n: number): string => `01JABCDEFGHJKMNPQRSTVWX${String(n).padStart(3, '0')}`;

let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','Studio','studio',1,1,1)").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','studio','k','ready','none',1,1)").run();
});
afterEach(() => db.close());

function seed(n: number, modality: 'image' | 'video', created: number, fav = 0, over: { deleted?: boolean } = {}): string {
  db.prepare("INSERT INTO card (id,node_id,kind) VALUES (?,'n1','studio')").run(`c${n}`);
  db.prepare('INSERT INTO studio_submission (id,card_id,modality,model_id,user_prompt,options_json,created_at) VALUES (?,?,?,?,?,?,?)').run(`s${n}`, `c${n}`, modality, 'm', `prompt ${n}`, '{}', created);
  db.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at,favorite,deleted_at) VALUES (?,?,1,0,'standard','m','x','{}','ready',?,?,?)").run(id(n), `c${n}`, created, fav, over.deleted ? 5 : null);
  return id(n);
}
function ctx(): HandlerCtx {
  const open = { readOnly: false, db: { sqlite: db }, tx: <T>(fn: (tx: unknown) => T): T => fn({ sqlite: db }) };
  const engine = { get: () => ({ current: (p: string) => (p === 'p' ? open : undefined) }) } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 9, engine, projectId: 'p' } as unknown as HandlerCtx;
}
const run = (p: { type: 'all' | 'image' | 'video'; favorites: boolean; cursor?: string; limit: number }): StudioHistoryResult => query.handle(ctx(), p) as StudioHistoryResult;

describe('studio.history', () => {
  it('is discovered on the project stream', () => {
    expect(discoverQueries().get('studio.history')?.stream).toBe('project');
  });

  it('lists newest first with the filtered total, hiding deleted takes', () => {
    seed(1, 'image', 100);
    seed(2, 'video', 200);
    seed(3, 'image', 300);
    seed(4, 'image', 400, 0, { deleted: true });
    const r = run({ type: 'all', favorites: false, limit: 10 });
    expect(r.items.map((i) => i.takeId)).toEqual([id(3), id(2), id(1)]);
    expect(r.total).toBe(3);
    expect(r.nextCursor).toBeNull();
  });

  it('combines the type filter and the favorites flag', () => {
    seed(1, 'image', 100, 1);
    seed(2, 'video', 200, 1);
    seed(3, 'image', 300, 0);
    expect(run({ type: 'image', favorites: false, limit: 10 }).total).toBe(2);
    const r = run({ type: 'image', favorites: true, limit: 10 });
    expect(r.items.map((i) => i.takeId)).toEqual([id(1)]);
    expect(r.items[0]?.favorite).toBe(true);
    expect(r.total).toBe(1);
    expect(run({ type: 'all', favorites: true, limit: 10 }).total).toBe(2);
  });

  it('pages by cursor without gaps or repeats, including equal timestamps', () => {
    for (let i = 1; i <= 5; i++) seed(i, 'image', i < 4 ? 100 : 200 + i);
    const a = run({ type: 'all', favorites: false, limit: 2 });
    expect(a.items).toHaveLength(2);
    expect(a.total).toBe(5);
    const b = run({ type: 'all', favorites: false, limit: 2, cursor: a.nextCursor! });
    const c = run({ type: 'all', favorites: false, limit: 2, cursor: b.nextCursor! });
    expect(c.nextCursor).toBeNull();
    expect([...a.items, ...b.items, ...c.items].map((i) => i.takeId)).toEqual([id(5), id(4), id(3), id(2), id(1)]);
  });

  it('rejects a malformed cursor', () => {
    expect(() => run({ type: 'all', favorites: false, limit: 2, cursor: 'x' })).toThrow();
  });
});

describe('studio.favorite', () => {
  it('toggles take.favorite and the history reflects it', async () => {
    const t = seed(1, 'image', 100);
    await command.handle(ctx(), { takeId: t, favorite: true });
    expect(run({ type: 'all', favorites: true, limit: 5 }).total).toBe(1);
    await command.handle(ctx(), { takeId: t, favorite: false });
    expect(run({ type: 'all', favorites: true, limit: 5 }).total).toBe(0);
  });

  it('rejects an unknown take', () => {
    expect(() => command.handle(ctx(), { takeId: id(99), favorite: true })).toThrow();
  });
});
