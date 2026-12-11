import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ModelManifestEntry } from './models';
import { createModelStore, type ModelRequest, type ModelStoreEvent, type ModelResponse } from './store';

const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const A = Buffer.from('a'.repeat(1000));
const B = Buffer.from('b'.repeat(3000));
const entry = (id: string, revision: string, bad = false): ModelManifestEntry => ({
  id,
  name: id,
  description: 'd',
  repo: 'org/' + id,
  revision,
  files: [
    { path: 'config.json', bytes: A.length },
    { path: 'onnx/m.onnx', bytes: B.length, sha256: bad ? '0'.repeat(64) : sha(B) },
  ],
  totalBytes: A.length + B.length,
});
const REV = 'a'.repeat(40);
const bodyOf = (b: Buffer): AsyncIterable<Buffer> =>
  (async function* () {
    for (let i = 0; i < b.length; i += 500) yield b.subarray(i, i + 500);
  })();
const ok = (b: Buffer): ModelResponse => ({ statusCode: 200, headers: {}, body: bodyOf(b) });

let dir: string;
let urls: string[];
let events: ModelStoreEvent[];
let logs: string[];
let clock: number;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-model-'));
  urls = [];
  events = [];
  logs = [];
  clock = 0;
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const serve =
  (map: Record<string, ModelResponse | ((url: string) => ModelResponse)>): ModelRequest =>
  async (url) => {
    urls.push(url);
    const hit = Object.entries(map).find(([k]) => url.endsWith(k));
    if (!hit) return { statusCode: 404, headers: {}, body: bodyOf(Buffer.alloc(0)) };
    return typeof hit[1] === 'function' ? hit[1](url) : hit[1];
  };
const make = (request: ModelRequest, models = [entry('m1', REV), entry('m2', REV)]) =>
  createModelStore({
    userData: dir,
    models,
    request,
    emit: (e) => events.push(e),
    log: (l) => logs.push(l),
    now: () => (clock += 200),
    progressIntervalMs: 500,
  });
const happy = () => serve({ 'config.json': () => ok(A), 'onnx/m.onnx': () => ok(B) });

describe('transcribe model store (E8-T01b)', () => {
  it('makes no network call until downloadModel (row headline)', async () => {
    const store = make(happy());
    expect(store.list().map((m) => m.state)).toEqual(['absent', 'absent']);
    expect(store.cancel('m1')).toEqual({ cancelled: false });
    expect(store.remove('m1')).toEqual({ removed: false });
    expect(urls).toEqual([]);
    await store.download('m1');
    await store.idle();
    expect(urls.length).toBe(2);
  });

  it('downloads to ready with files in place, progress in order, no .part left', async () => {
    const store = make(happy());
    expect(await store.download('m1')).toEqual({ state: 'downloading' });
    await store.idle();
    const root = join(dir, 'models', 'transcribe', 'm1', REV);
    expect(existsSync(join(root, 'onnx', 'm.onnx'))).toBe(true);
    expect(readdirSync(root, { recursive: true }).some((f) => String(f).endsWith('.part'))).toBe(false);
    expect(store.list()[0]).toMatchObject({ id: 'm1', state: 'ready', receivedBytes: 4000 });
    expect(urls[0]).toBe(`https://huggingface.co/org/m1/resolve/${REV}/config.json`);
    expect(events[0]).toMatchObject({ modelId: 'm1', state: 'downloading', receivedBytes: 0, totalBytes: 4000 });
    expect(events.at(-1)).toMatchObject({ state: 'ready', receivedBytes: 4000 });
    const got = events.map((e) => e.receivedBytes);
    expect(got).toEqual([...got].sort((a, b) => a - b));
    expect(events.length).toBeGreaterThan(2);
    // at most one progress event per interval: fewer events than chunks (8)
    expect(events.filter((e) => e.state === 'downloading').length).toBeLessThan(8);
  });

  it('a second download of the same model returns downloading; another model is busy:', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const store = make(
      serve({
        'config.json': () => ({ statusCode: 200, headers: {}, body: (async function* () { await gate; yield A; })() }),
        'onnx/m.onnx': () => ok(B),
      }),
    );
    await store.download('m1');
    expect(await store.download('m1')).toEqual({ state: 'downloading' });
    await expect(store.download('m2')).rejects.toMatchObject({ kine: { code: 'invalid_request', message: expect.stringMatching(/^busy:/) } });
    release();
    await store.idle();
    expect(store.list()[0]!.state).toBe('ready');
  });

  it('a sha256 mismatch fails with no files', async () => {
    const store = make(happy(), [entry('m1', REV, true)]);
    await store.download('m1');
    await store.idle();
    expect(store.list()[0]).toMatchObject({ state: 'failed', error: 'Model file check failed' });
    expect(events.at(-1)).toMatchObject({ state: 'failed', error: 'Model file check failed' });
    expect(existsSync(join(dir, 'models', 'transcribe', 'm1', REV, 'onnx', 'm.onnx'))).toBe(false);
    expect(readdirSync(join(dir, 'models', 'transcribe', 'm1', REV), { recursive: true }).filter((f) => String(f).endsWith('.part'))).toEqual([]);
  });

  it('a size mismatch fails', async () => {
    const store = make(serve({ 'config.json': () => ok(Buffer.from('short')), 'onnx/m.onnx': () => ok(B) }));
    await store.download('m1');
    await store.idle();
    expect(store.list()[0]).toMatchObject({ state: 'failed', error: 'Model file check failed' });
  });

  it('follows a redirect to an allowed https host', async () => {
    const store = make(
      serve({
        'config.json': () => ({ statusCode: 302, headers: { location: 'https://cas-server.xethub.hf.co/x/abc?sig=1' }, body: bodyOf(Buffer.alloc(0)) }),
        'abc?sig=1': () => ok(A),
        'onnx/m.onnx': () => ok(B),
      }),
    );
    await store.download('m1');
    await store.idle();
    expect(store.list()[0]!.state).toBe('ready');
  });

  it.each([
    ['unlisted host', 'https://evil.example.com/f'],
    ['http', 'http://cas-server.xethub.hf.co/f'],
  ])('refuses a redirect to %s', async (_n, location) => {
    const store = make(serve({ 'config.json': () => ({ statusCode: 302, headers: { location }, body: bodyOf(Buffer.alloc(0)) }) }));
    await store.download('m1');
    await store.idle();
    expect(store.list()[0]!.state).toBe('failed');
    expect(urls.some((u) => u.includes('evil.example.com') || u.startsWith('http://'))).toBe(false);
  });

  it('cancel leaves no .part and the model absent; remove deletes a ready model', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const store = make(
      serve({
        'config.json': () => ok(A),
        'onnx/m.onnx': () => ({
          statusCode: 200,
          headers: {},
          body: (async function* () { yield B.subarray(0, 500); await gate; yield B.subarray(500); })(),
        }),
      }),
    );
    await store.download('m1');
    await new Promise((r) => setTimeout(r, 20));
    expect(store.cancel('m1')).toEqual({ cancelled: true });
    release();
    await store.idle();
    expect(store.list()[0]!.state).toBe('absent');
    const root = join(dir, 'models', 'transcribe', 'm1', REV);
    expect(existsSync(root) ? readdirSync(root, { recursive: true }).filter((f) => String(f).endsWith('.part')) : []).toEqual([]);

    const s2 = make(happy());
    await s2.download('m2');
    await s2.idle();
    expect(s2.list()[1]!.state).toBe('ready');
    expect(s2.remove('m2')).toEqual({ removed: true });
    expect(s2.list()[1]!.state).toBe('absent');
    expect(existsSync(join(dir, 'models', 'transcribe', 'm2'))).toBe(false);
  });

  it('a ready model needs every file at its byte size', async () => {
    const store = make(happy());
    await store.download('m1');
    await store.idle();
    rmSync(join(dir, 'models', 'transcribe', 'm1', REV, 'config.json'));
    expect(store.list()[0]!.state).toBe('absent');
  });

  it('maps no connection and HTTP errors; no URL in events, logs or errors', async () => {
    const down = make(async (url) => { urls.push(url); throw new Error(`connect ECONNREFUSED ${url}`); });
    await down.download('m1');
    await down.idle();
    expect(down.list()[0]).toMatchObject({ state: 'failed', error: 'No connection' });

    const http = make(serve({ 'config.json': () => ({ statusCode: 503, headers: {}, body: bodyOf(Buffer.alloc(0)) }) }));
    await http.download('m2');
    await http.idle();
    expect(http.list()[1]).toMatchObject({ state: 'failed', error: 'Model download failed (503)' });

    const text = JSON.stringify({ events, logs, list: [down.list(), http.list()] });
    expect(text).not.toMatch(/https?:\/\//);
    expect(text).not.toMatch(/huggingface/);
  });
});
