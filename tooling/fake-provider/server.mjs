#!/usr/bin/env node
// Local fake BytePlus-shaped provider (14 §7, Q-1-35). Node `http`, port 0, prints `LISTENING <port>`.
// 1.15b: `GET /api/v3/models` (valid key `test-valid` or `test-valid-*`, anything else 401 AuthenticationError).
// 1.33 adds the task routes and scenario controls. Point the app at it with
// KINE_TEST_BYTEPLUS_BASE_URL=http://127.0.0.1:<port>/api/v3 (honoured only in KINE_TEST_MODE builds, Q-1-26).
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

// Valid keys: `test-valid`, and `test-valid-<anything>` (a key of 12+ characters is the only kind that has a last4, Q-1-76).
export const VALID_KEY = 'test-valid';
const isValidKey = (k) => k === VALID_KEY || (k !== null && k.startsWith(`${VALID_KEY}-`));
const BASE = '/api/v3';

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function bearer(req) {
  const h = req.headers['authorization'];
  return typeof h === 'string' && h.startsWith('Bearer ') ? h.slice('Bearer '.length) : null;
}

export function createFakeProvider() {
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === `${BASE}/models`) {
      if (!isValidKey(bearer(req))) {
        sendJson(res, 401, {
          error: { code: 'AuthenticationError', message: 'The API key in the request is missing or invalid.' },
          request_id: 'fake-request',
        });
        return;
      }
      sendJson(res, 200, {
        object: 'list',
        data: [{ id: 'dreamina-seedance-2-5-260628', object: 'model' }],
      });
      return;
    }
    sendJson(res, 404, { error: { code: 'NotFound', message: `No fake route for ${req.method} ${url.pathname}` } });
  });
}

// Run directly: listen on an OS-assigned port and announce it for the harness.
// `file://${argv[1]}` is wrong on Windows (`file://D:\\...` vs `file:///D:/...`), so compare real file URLs.
const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  const server = createFakeProvider();
  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    process.stdout.write(`LISTENING ${typeof addr === 'object' && addr ? addr.port : ''}\n`);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
}
