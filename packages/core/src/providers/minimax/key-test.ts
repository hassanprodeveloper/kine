// MiniMax key test: `GET https://api.minimax.io/v2/query/video_generation?page_size=1` with `Authorization: Bearer <API key>`
// (spec 05 Key tests, `docs/spec/05-provider-layer.md`; sources
// https://platform.minimax.io/docs/api-reference/video-generation-v2-list.md and .../errorcode, 2026-12-01).
// 200 is valid, 401 invalid, 429 rate-limited. It cannot detect a zero balance (402 is documented only on create).
import type { AfterSave, KeyTest } from '../key-tests';

export const keyTest: KeyTest = (engine, candidateKey) => {
  const client = engine.get('minimax');
  if (candidateKey !== undefined) return client.testKey(candidateKey);
  client.clearKeyCache();
  return client.testKey();
};

export const afterSave: AfterSave = (engine) => engine.get('minimax').clearKeyCache();
