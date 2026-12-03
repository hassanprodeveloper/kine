#!/usr/bin/env node
// Local fake BytePlus-shaped provider (14 §7, Q-1-35). Node `http`, port 0, prints `LISTENING <port>`.
// 1.15b: `GET /api/v3/models` (valid key `test-valid` or `test-valid-*`, anything else 401 AuthenticationError).
// 1.33 adds the task routes and scenario controls (Q-1-35):
//   POST /api/v3/contents/generations/tasks      create (scenario decides the outcome)
//   GET  /api/v3/contents/generations/tasks/{id} status by elapsed time: queued -> running -> succeeded (+ content.video_url)
//   GET  /api/v3/contents/generations/tasks?filter.task_ids=...  list by ids -> { items, total }
//   GET  /media/clip.mp4                         the result video (committed 2 s 640x360 H.264 fixture), Range supported.
//        Kine only downloads from https (12 §7), so with KINE_FAKE_PROVIDER_TLS_KEY / _CERT (PEM file paths) a second HTTPS
//        listener serves it and `content.video_url` points there (launch the app with NODE_EXTRA_CA_CERTS=<cert>);
//        the script prints `LISTENING_TLS <port>` after `LISTENING <port>`. Without them the URL is plain http.
//   V15-T12 key-test routes for the providers with a client but no ModelAdapter (Q-V13-3), each under its own prefix so the app's
//   KINE_TEST_<ID>_BASE_URL (honoured only with KINE_TEST_MODE=1, in each provider module) points at `http://127.0.0.1:<port>/<id>/...`:
//   GET /openai/v1/models (Bearer) | /google/v1beta/models (x-goog-api-key; bad key 400) | /kling/account/costs (Bearer; 200 {code:0}, bad key 401 {code:1000})
//   | /minimax/v2/query/video_generation (Bearer). Valid keys are the same `test-valid` family; anything else 401 (Gemini 400).
//   POST /__scenario {create, poll?}             change scenarios at runtime (test tooling only)
// Create scenarios (env KINE_FAKE_PROVIDER_CREATE at start, or POST /__scenario): ok | fail-401 | fail-5xx | drop-after-send.
//   fail-401 -> 401 AuthenticationError (rejected, no task); fail-5xx -> 500 (no task, but the client cannot know);
//   drop-after-send -> the task IS created, then the socket is destroyed before any response (DL-29 "unknown").
// Poll scenarios (env KINE_FAKE_PROVIDER_POLL): ok | fail-task (status failed, provider_error) | fail-content (Output* content error).
// KINE_FAKE_PROVIDER_TASK_MS (default 2000) is how long a task takes to succeed. Point the app at it with
// KINE_TEST_BYTEPLUS_BASE_URL=http://127.0.0.1:<port>/api/v3 (honoured only in KINE_TEST_MODE builds, Q-1-26).
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// Valid keys: `test-valid`, and `test-valid-<anything>` (a key of 12+ characters is the only kind that has a last4, Q-1-76).
export const VALID_KEY = 'test-valid';
const isValidKey = (k) => k === VALID_KEY || (k !== null && k.startsWith(`${VALID_KEY}-`));
const BASE = '/api/v3';
const TASKS = `${BASE}/contents/generations/tasks`;
const CLIP = path.join(path.dirname(fileURLToPath(import.meta.url)), 'media', 'clip.mp4');
const CREATE_SCENARIOS = new Set(['ok', 'fail-401', 'fail-5xx', 'drop-after-send']);
const POLL_SCENARIOS = new Set(['ok', 'fail-task', 'fail-content']);

/** Key-test routes of the providers without a ModelAdapter (V15-T12). Shapes follow each client's mapping of 200 / 401 / 400. */
export const KEY_TEST_ROUTES = {
  '/openai/v1/models': {
    header: 'authorization',
    ok: { object: 'list', data: [] },
    badStatus: 401,
    bad: { error: { message: 'Incorrect API key provided.', type: 'invalid_request_error', code: 'invalid_api_key' } },
  },
  '/google/v1beta/models': {
    header: 'x-goog-api-key',
    ok: { models: [] },
    badStatus: 400,
    bad: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } },
  },
  '/kling/account/costs': {
    header: 'authorization',
    ok: { code: 0, message: 'SUCCEED', request_id: 'fake-request', data: { status: 0, resource_pack_subscribe_infos: [] } },
    badStatus: 401,
    bad: { code: 1000, message: 'Authentication failed', request_id: 'fake-request' },
  },
  '/minimax/v2/query/video_generation': {
    header: 'authorization',
    ok: { tasks: [], base_resp: { status_code: 0, status_msg: 'success' } },
    badStatus: 401,
    bad: { base_resp: { status_code: 1004, status_msg: 'login fail: Please carry the API secret key in the Authorization field' } },
  },
};

function sendJson(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
  res.end(text);
}

function bearer(req) {
  const h = req.headers['authorization'];
  return typeof h === 'string' && h.startsWith('Bearer ') ? h.slice('Bearer '.length) : null;
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => resolve(''));
  });
}

function sendClip(req, res) {
  const size = fs.statSync(CLIP).size;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers['range'] ?? '');
  const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' };
  if (m !== null && (m[1] !== '' || m[2] !== '')) {
    const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
    const end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
    if (start >= size || start > end) {
      res.writeHead(416, { 'content-range': `bytes */${size}` });
      res.end();
      return;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    fs.createReadStream(CLIP, { start, end }).pipe(res);
    return;
  }
  res.writeHead(200, { ...headers, 'content-length': size });
  fs.createReadStream(CLIP).pipe(res);
}

/** `mediaOrigin()` returns the origin that `content.video_url` uses (set once the HTTPS listener is up). */
export function createFakeProvider(opts = {}) {
  const mediaOrigin = opts.mediaOrigin ?? (() => undefined);
  const taskMs = opts.taskMs ?? Number(process.env['KINE_FAKE_PROVIDER_TASK_MS'] ?? 2000);
  const state = {
    create: opts.create ?? process.env['KINE_FAKE_PROVIDER_CREATE'] ?? 'ok',
    poll: opts.poll ?? process.env['KINE_FAKE_PROVIDER_POLL'] ?? 'ok',
  };
  /** id -> created-at ms */
  const tasks = new Map();
  let seq = 0;

  const taskBody = (id, host) => {
    const age = Date.now() - tasks.get(id);
    const base = { id, model: 'dreamina-seedance-2-5-260628', created_at: Math.floor(tasks.get(id) / 1000) };
    if (age < taskMs / 3) return { ...base, status: 'queued' };
    if (age < taskMs) return { ...base, status: 'running' };
    if (state.poll === 'fail-task') return { ...base, status: 'failed', error: { code: 'InternalServiceError', message: 'The task failed inside the provider.' } };
    if (state.poll === 'fail-content') return { ...base, status: 'failed', error: { code: 'OutputVideoSensitiveContentDetected', message: 'The generated video may contain sensitive content.' } };
    return {
      ...base,
      status: 'succeeded',
      updated_at: Math.floor((tasks.get(id) + taskMs) / 1000),
      content: { video_url: `${mediaOrigin() ?? `http://${host}`}/media/clip.mp4` },
      usage: { completion_tokens: 1000, total_tokens: 1000 },
    };
  };

  return http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/media/clip.mp4') {
      sendClip(req, res);
      return;
    }
    if (req.method === 'POST' && url.pathname === '/__scenario') {
      let body = {};
      try {
        body = JSON.parse(await readBody(req));
      } catch {
        // falls through to 400
      }
      const { create, poll } = body;
      if ((create !== undefined && !CREATE_SCENARIOS.has(create)) || (poll !== undefined && !POLL_SCENARIOS.has(poll))) {
        sendJson(res, 400, { error: { code: 'BadScenario', message: 'unknown scenario' } });
        return;
      }
      if (create !== undefined) state.create = create;
      if (poll !== undefined) state.poll = poll;
      sendJson(res, 200, { ...state, tasks: tasks.size });
      return;
    }
    if (url.pathname === TASKS || url.pathname.startsWith(`${TASKS}/`)) {
      if (!isValidKey(bearer(req))) {
        sendJson(res, 401, { error: { code: 'AuthenticationError', message: 'The API key in the request is missing or invalid.' }, request_id: 'fake-request' });
        return;
      }
      if (req.method === 'POST' && url.pathname === TASKS) {
        await readBody(req);
        if (state.create === 'fail-401') {
          sendJson(res, 401, { error: { code: 'AuthenticationError', message: 'The API key in the request is missing or invalid.' }, request_id: 'fake-request' });
          return;
        }
        if (state.create === 'fail-5xx') {
          sendJson(res, 500, { error: { code: 'InternalServiceError', message: 'The service encountered an unexpected error.' }, request_id: 'fake-request' });
          return;
        }
        const id = `cgt-fake-${++seq}-${Date.now().toString(36)}`;
        tasks.set(id, Date.now());
        if (state.create === 'drop-after-send') {
          req.socket.destroy(); // the task exists at the provider; the client never hears back
          return;
        }
        sendJson(res, 200, { id });
        return;
      }
      if (req.method === 'GET' && url.pathname === TASKS) {
        const ids = url.searchParams.getAll('filter.task_ids');
        const items = [...tasks.keys()].filter((id) => ids.length === 0 || ids.includes(id)).map((id) => taskBody(id, req.headers.host));
        sendJson(res, 200, { items, total: items.length });
        return;
      }
      if (req.method === 'GET') {
        const id = decodeURIComponent(url.pathname.slice(TASKS.length + 1));
        if (!tasks.has(id)) {
          sendJson(res, 404, { error: { code: 'ResourceNotFound', message: `The task ${id} does not exist.` }, request_id: 'fake-request' });
          return;
        }
        sendJson(res, 200, taskBody(id, req.headers.host));
        return;
      }
    }
    if (req.method === 'GET' && url.pathname in KEY_TEST_ROUTES) {
      const r = KEY_TEST_ROUTES[url.pathname];
      const key = r.header === 'authorization' ? bearer(req) : (req.headers[r.header] ?? null);
      if (!isValidKey(typeof key === 'string' ? key : null)) {
        sendJson(res, r.badStatus, r.bad);
        return;
      }
      sendJson(res, 200, r.ok);
      return;
    }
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
  let tlsOrigin;
  const server = createFakeProvider({ mediaOrigin: () => tlsOrigin });
  let tls;
  const keyFile = process.env['KINE_FAKE_PROVIDER_TLS_KEY'];
  const certFile = process.env['KINE_FAKE_PROVIDER_TLS_CERT'];
  if (keyFile && certFile) {
    tls = https.createServer({ key: fs.readFileSync(keyFile), cert: fs.readFileSync(certFile) }, (req, res) => {
      if (req.method === 'GET' && new URL(req.url ?? '/', 'https://127.0.0.1').pathname === '/media/clip.mp4') sendClip(req, res);
      else sendJson(res, 404, { error: { code: 'NotFound', message: 'media only' } });
    });
    tls.listen(0, '127.0.0.1', () => {
      tlsOrigin = `https://127.0.0.1:${tls.address().port}`;
      process.stdout.write(`LISTENING_TLS ${tls.address().port}\n`);
    });
  }
  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    process.stdout.write(`LISTENING ${typeof addr === 'object' && addr ? addr.port : ''}\n`);
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => server.close(() => process.exit(0)));
}
