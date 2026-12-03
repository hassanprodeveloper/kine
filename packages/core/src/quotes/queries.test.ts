// Per-op quote queries (ST-06): demo manifest -> demo credits exact; real manifest without a price -> unknown.
import { describe, expect, it } from 'vitest';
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
