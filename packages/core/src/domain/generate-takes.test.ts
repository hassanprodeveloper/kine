// createTakes (Q-2-45): rows, events and card update shared by card.generate and sheet.generate.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProjectTx } from '../project/hooks';
import { createTakes } from './generate-takes';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','root','k','ready','none',1,1)").run();
  db.prepare("INSERT INTO card (id,node_id,kind,take_count) VALUES ('c1','n1','shot_video',1)").run();
  db.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES ('t0','c1',1,0,'standard','m','p','{}','ready',1)").run();
});
afterEach(() => db.close());

describe('createTakes', () => {
  it('inserts n numbered takes with a waiting attempt each, stages the events and updates the card', () => {
    const emitted: { type: string }[][] = [];
    const ctxArg = { clientId: 'c' };
    let seenCtx: unknown;
    const events = { emit: (i: { type: string }[], c: unknown) => (emitted.push(i), (seenCtx = c), []) };
    const calls: [number, number][] = [];
    const { takeIds } = createTakes({ sqlite: db } as unknown as ProjectTx, { events } as never, ctxArg, {
      card: { id: 'c1', take_count: 1 },
      n: 2,
      kind: 'standard',
      modelId: 'm',
      provider: 'p',
      now: 9,
      requestFor: (number, i) => (calls.push([number, i]), { number }),
    });
    expect(takeIds).toHaveLength(2);
    expect(calls).toEqual([[2, 0], [3, 1]]);
    const takes = db.prepare('SELECT number, variant_index, status, request_json, created_at FROM take WHERE id IN (?, ?) ORDER BY number').all(...takeIds);
    expect(takes).toEqual([
      { number: 2, variant_index: 0, status: 'waiting', request_json: '{"number":2}', created_at: 9 },
      { number: 3, variant_index: 1, status: 'waiting', request_json: '{"number":3}', created_at: 9 },
    ]);
    expect(db.prepare('SELECT state, number, trigger FROM attempt').all()).toEqual([
      { state: 'waiting', number: 1, trigger: 'user' },
      { state: 'waiting', number: 1, trigger: 'user' },
    ]);
    expect(db.prepare('SELECT current_take_id AS c, take_count AS n FROM card').get()).toEqual({ c: takeIds[1], n: 3 });
    expect(emitted.flat().map((e) => e.type)).toEqual(['take.upserted', 'attempt.updated', 'take.upserted', 'attempt.updated', 'card.upserted']);
    expect(seenCtx).toBe(ctxArg);
  });
});
