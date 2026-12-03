// Gemini key test: `GET https://generativelanguage.googleapis.com/v1beta/models` with `x-goog-api-key` (spec 05 Key tests,
// `docs/spec/05-provider-layer.md:25,60`; sources https://aistudio.google.com/api-reference/models and
// https://aistudio.google.com/docs/api-errors, 2026-12-01). Success status and invalid-key status (400 or 403) are
// UNVERIFIED, as is "free of charge" (contract test: bad key, `?pageSize=1`). It wraps `client.testKey` (`google/client.ts`).
import type { AfterSave, KeyTest } from '../key-tests';

export const keyTest: KeyTest = (engine, candidateKey) => {
  const client = engine.get('google');
  if (candidateKey !== undefined) return client.testKey(candidateKey);
  client.clearKeyCache();
  return client.testKey();
};

export const afterSave: AfterSave = (engine) => engine.get('google').clearKeyCache();
