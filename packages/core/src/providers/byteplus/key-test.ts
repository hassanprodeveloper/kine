// BytePlus key test: the free `GET /models` call with `Authorization: Bearer <API key>` against the data plane
// `https://ark.ap-southeast.bytepluses.com/api/v3` (spec 05 §1 table, `docs/spec/05-provider-layer.md:20`;
// sources https://docs.byteplus.com/en/docs/modelark/base-url-and-authentication and
// https://docs.byteplus.com/en/docs/modelark/models-api). It wraps the existing `client.testKey`
// (`byteplus/client.ts:16`), which maps the response codes; this file adds no provider fact.
import type { AfterSave, KeyTest } from '../key-tests';

export const keyTest: KeyTest = (engine, candidateKey) => {
  const client = engine.get('byteplus');
  if (candidateKey !== undefined) return client.testKey(candidateKey);
  client.clearKeyCache(); // the saved key may have been replaced since the client cached it
  return client.testKey();
};

/** The client caches the key it last read; a newly saved key must be read again. */
export const afterSave: AfterSave = (engine) => engine.get('byteplus').clearKeyCache();
