// Run: node --test tooling/fake-provider/server.test.mjs
// Each key-test route (V15-T12) answers the shape its client expects: 200 for a `test-valid*` key, the client's "invalid" status otherwise.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createFakeProvider, KEY_TEST_ROUTES } from './server.mjs';

let server;
let origin;
before(async () => {
  server = createFakeProvider();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));

const get = (p, header, key) => fetch(`${origin}${p}`, { headers: key === undefined ? {} : { [header]: header === 'authorization' ? `Bearer ${key}` : key } });

for (const [route, spec] of Object.entries(KEY_TEST_ROUTES)) {
  test(`${route}: valid key -> 200, bad key -> ${spec.badStatus}, no key -> ${spec.badStatus}`, async () => {
    const ok = await get(route, spec.header, 'test-valid-abcd1234');
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), spec.ok);
    const bad = await get(route, spec.header, 'nope');
    assert.equal(bad.status, spec.badStatus);
    assert.deepEqual(await bad.json(), spec.bad);
    assert.equal((await get(route, spec.header)).status, spec.badStatus);
  });
}

test('client-specific shapes: Kling body code, Gemini 400, query strings ignored', async () => {
  assert.equal(((await (await get('/kling/account/costs?start_time=1&end_time=2', 'authorization', 'test-valid')).json())).code, 0);
  assert.equal(((await (await get('/kling/account/costs', 'authorization', 'x')).json())).code, 1000);
  assert.equal((await get('/google/v1beta/models', 'x-goog-api-key', 'x')).status, 400);
  assert.equal((await get('/minimax/v2/query/video_generation?page_size=1', 'authorization', 'test-valid')).status, 200);
});

test('the BytePlus models route is unchanged', async () => {
  assert.equal((await get('/api/v3/models', 'authorization', 'test-valid')).status, 200);
  assert.equal((await get('/api/v3/models', 'authorization', 'x')).status, 401);
});
