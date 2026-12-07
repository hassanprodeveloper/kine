// credits.ledger (V12-T06): registered, read-only, returns the ledger shape.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { CreditsLedgerResultSchema, querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './credits-ledger';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
});
afterEach(() => db.close());

it('is discovered, returns the ledger and writes nothing', () => {
  expect(discoverQueries().get('credits.ledger')?.stream).toBe('project');
  expect(querySchemas['credits.ledger']).toBeDefined();
  db.exec("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','take','a.png','ready','imported',1)");
  const open = { root: '/x', db: { sqlite: db } };
  const engine = { get: () => ({ current: () => open }) } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, projectId: 'p' } as Parameters<typeof query.handle>[0];
  const r = CreditsLedgerResultSchema.parse(query.handle(ctx, {}));
  expect(r.entries.map((e) => e.key)).toEqual(['asset:a1']);
  expect(db.prepare('SELECT COUNT(*) AS n FROM credit_entry').get()).toEqual({ n: 0 });
});
