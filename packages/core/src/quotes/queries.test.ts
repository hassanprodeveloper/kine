// Per-op quote queries (ST-06): demo manifest -> demo credits exact; real manifest without a price -> unknown.
import { describe, expect, it } from 'vitest';
import type { ShotCut } from '@kine/schema';
import { writeCuts } from '../domain/shot-cuts';
import type { EngineContext } from '../modules';
import { query as cardQuote } from '../queries/card-quote';
import { query as sheetQuote } from '../queries/sheet-quote';
import { query as shotsQuote } from '../queries/shots-quote';

const ID = '01JABCDEFGHJKMNPQRSTVWXYZ0';
const MODELS: Record<string, unknown> = {
  real: { id: 'real', modality: 'video', displayName: 'Real' },
  demo: { id: 'demo', modality: 'video', displayName: 'Demo', demo: true },
  'real-img': { id: 'real-img', modality: 'image', displayName: 'RealImg' },
  'demo-img': { id: 'demo-img', modality: 'image', displayName: 'DemoImg', demo: true },
};
function ctx(model: string) {
  const sqlite = {
    prepare: (sql: string) => ({
      get: () => (sql.includes('FROM card c JOIN shot s') ? { model_id: model, id: 's' } : sql.includes('FROM node') ? { id: ID } : { s: '{}' }),
      all: () => [{ model_id: model }, { model_id: model }],
    }),
  };
  const catalog = { get: (id: string) => MODELS[id], models: () => Object.values(MODELS), availability: () => Object.keys(MODELS).map((modelId) => ({ modelId, available: true })) };
  const settings = { get: (k: string) => (k === 'defaults' ? { imageModel: model, videoModel: null } : []) };
  const engine = { has: () => false, get: (k: string) => (k === 'catalog' ? catalog : k === 'settings' ? settings : { current: () => ({ db: { sqlite } }) }) } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 1, engine, projectId: 'p' } as Parameters<typeof cardQuote.handle>[0];
}

describe('<op>.quote', () => {
  it('card.quote', () => {
    expect(cardQuote.handle(ctx('demo'), { cardId: ID, variants: 2 })).toMatchObject({ amount: 2, unit: 'demo credits', confidence: 'exact' });
    expect(cardQuote.handle(ctx('real'), { cardId: ID })).toMatchObject({ amount: null, confidence: 'unknown' });
  });
  it('shots.quote', () => {
    expect(shotsQuote.handle(ctx('demo'), { shotsNodeId: ID })).toMatchObject({ amount: 2, confidence: 'exact' });
    expect(shotsQuote.handle(ctx('real'), { shotsNodeId: ID })).toMatchObject({ amount: null, confidence: 'unknown' });
  });
  it('sheet.quote', () => {
    expect(sheetQuote.handle(ctx('demo-img'), { lookId: ID, modelId: 'demo-img' })).toMatchObject({ amount: 1, confidence: 'exact' });
    expect(sheetQuote.handle(ctx('real-img'), { lookId: ID, modelId: 'real-img' })).toMatchObject({ amount: null, confidence: 'unknown' });
  });
});

// Multi-cut shots (V7-T08, DL-105 (1), (4)): a shot is one generation, so cuts never change a quote.
const cut = (ord: number, startSec: number, endSec: number): ShotCut => ({ ord, startSec, endSec, framing: null, angle: null, move: null, action: `cut ${ord}`, dialogue: null, refs: [] });
/** Stub project db: `writeCuts` fills `cuts`; any quote query that reads `shot_cut` fails the test. */
function cutCtx(model: string, shotIds: string[]) {
  const cuts = new Map<string, number>();
  const sqlite = {
    prepare: (sql: string) => {
      if (sql.includes('shot_cut') && !sql.startsWith('DELETE') && !sql.startsWith('INSERT')) throw new Error('quote read shot_cut');
      return {
        run: (...a: unknown[]) => { if (sql.startsWith('INSERT')) cuts.set(String(a[1]), (cuts.get(String(a[1])) ?? 0) + 1); },
        get: () => (sql.includes('FROM card c JOIN shot s') ? { model_id: model, id: shotIds[0] } : sql.includes('FROM node') ? { id: ID } : { s: '{}' }),
        all: () => shotIds.map(() => ({ model_id: model })),
      };
    },
  };
  const base = ctx(model);
  const engine = { ...(base.engine as object), get: (k: string) => (k === 'projects' ? { current: () => ({ db: { sqlite } }) } : (base.engine as unknown as { get: (k: string) => unknown }).get(k)) } as unknown as EngineContext;
  return { ctx: { ...base, engine } as typeof base, sqlite: sqlite as never, cuts };
}

describe('multi-cut shots quote as one take', () => {
  it('card.quote: 3-cut and 1-cut shots of one model quote equally', () => {
    const three = cutCtx('demo', ['s3']);
    writeCuts(three, 's3', [cut(1, 0, 2), cut(2, 2, 4), cut(3, 4, 6)]);
    const one = cutCtx('demo', ['s1']);
    writeCuts(one, 's1', [cut(1, 0, 6)]);
    expect(three.cuts.get('s3')).toBe(3);
    const q3 = cardQuote.handle(three.ctx, { cardId: ID });
    expect(q3).toEqual(cardQuote.handle(one.ctx, { cardId: ID }));
    expect(q3).toMatchObject({ amount: 1, confidence: 'exact' });
  });
  it('shots.quote: a node with a 3-cut and a 1-cut shot is 2 takes', () => {
    const c = cutCtx('demo', ['s3', 's1']);
    writeCuts(c, 's3', [cut(1, 0, 2), cut(2, 2, 4), cut(3, 4, 6)]);
    writeCuts(c, 's1', [cut(1, 0, 6)]);
    expect(shotsQuote.handle(c.ctx, { shotsNodeId: ID })).toMatchObject({ amount: 2, confidence: 'exact' });
  });
  it('a real model stays unknown whatever the cuts', () => {
    const c = cutCtx('real', ['s3', 's1']);
    writeCuts(c, 's3', [cut(1, 0, 2), cut(2, 2, 4), cut(3, 4, 6)]);
    expect(cardQuote.handle(c.ctx, { cardId: ID })).toMatchObject({ amount: null, confidence: 'unknown' });
    expect(shotsQuote.handle(c.ctx, { shotsNodeId: ID })).toMatchObject({ amount: null, confidence: 'unknown' });
  });
});
