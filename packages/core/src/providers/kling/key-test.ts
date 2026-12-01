// Kling key test: the free `GET /account/costs?start_time&end_time` call (QPS <= 1) with `Authorization: Bearer <API key>`
// against `https://api-singapore.klingai.com` (spec 05 Key tests, `docs/spec/05-provider-layer.md`; sources
// https://kling.ai/document-api/api/assets/account-usage.md and .../get-started/error-codes.md, 2026-12-01).
// It wraps `client.testKey` (`kling/client.ts`), which maps HTTP 200 + `code` 0 to valid and 401/1000-1004 to invalid.
import type { AfterSave, KeyTest } from '../key-tests';

export const keyTest: KeyTest = (engine, candidateKey) => {
  const client = engine.get('kling');
  if (candidateKey !== undefined) return client.testKey(candidateKey);
  client.clearKeyCache();
  return client.testKey();
};

export const afterSave: AfterSave = (engine) => engine.get('kling').clearKeyCache();
