// OpenAI key test: `GET https://api.openai.com/v1/models` with `Authorization: Bearer <API key>` (spec 05 Key tests,
// `docs/spec/05-provider-layer.md:24,59`; sources https://developers.openai.com/api/reference/resources/models/methods/list
// and https://developers.openai.com/api/docs/guides/error-codes, 2026-12-01). 200 = valid, 401 = invalid, 403 = forbidden,
// 429 = rate limited or quota. UNVERIFIED: the call is free and gives no quota error (contract test: zero-credit key).
// It wraps `client.testKey` (`openai/client.ts`).
import type { AfterSave, KeyTest } from '../key-tests';

export const keyTest: KeyTest = (engine, candidateKey) => {
  const client = engine.get('openai');
  if (candidateKey !== undefined) return client.testKey(candidateKey);
  client.clearKeyCache();
  return client.testKey();
};

export const afterSave: AfterSave = (engine) => engine.get('openai').clearKeyCache();
