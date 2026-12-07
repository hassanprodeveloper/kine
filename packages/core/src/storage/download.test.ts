// Atomic download (Task 1.28, 07 §9, 10 §4): `.part` -> verify -> fsync -> rename -> asset ready.
import { createHash } from 'node:crypto';
import { existsSync, realpathSync, symlinkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Event } from '@kine/schema';
import { MockAgent } from 'undici';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { KineErrorException } from '../errors';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { hook as interruptStale } from '../project/hooks/interrupt-stale-nodes';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { cleanStrayParts, createDownloader, createProgressThrottle, downloadAsset, type DownloadContext } from './download';

const migrations = resolve(__dirname, '../../../../migrations');
const HOST = 'https://cdn.example';
const REL = 'scenes/S001_a/SH01/takes/T01.mp4';

let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let clock: number;
let agent: MockAgent;
let events: Event[];

const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-dl-'));
  clock = 1_000;
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => clock },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [interruptStale],
  });
  const created = svc.create({ name: 'Film', root: join(dir, 'p') });
  project = svc.open(created.id);
  project.db.sqlite.pragma('foreign_keys = OFF'); // fixtures insert take/attempt without card/node parents
  events = [];
  project.events.on('asset.updated', (e) => void events.push(e));
  project.events.on('attempt.updated', (e) => void events.push(e));
  agent = new MockAgent();
  agent.disableNetConnect();
});
afterEach(async () => {
  await agent.close();
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

function seedAttempt(state = 'downloading', relPath = REL): { takeId: string; attemptId: string } {
  const takeId = 'T1';
  const attemptId = 'A1';
  project.db.sqlite
    .prepare('INSERT INTO take (id, card_id, number, variant_index, kind, request_json, status, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(takeId, 'C1', 1, 0, 'standard', JSON.stringify({ relPath }), state, 1);
  project.db.sqlite
    .prepare("INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?,?,1,'user',?,1)")
    .run(attemptId, takeId, state);
  return { takeId, attemptId };
}
const attemptState = (): string => (project.db.sqlite.prepare("SELECT state FROM attempt WHERE id='A1'").get() as { state: string }).state;
const assetRow = (rel = REL) =>
  project.db.sqlite.prepare('SELECT * FROM asset WHERE rel_path = ?').get(rel) as
    | { id: string; state: string; sha256: string | null; size_bytes: number | null; role: string; kind: string }
    | undefined;
const abs = (rel = REL): string => join(project.root, rel);

function ctxOf(over: Partial<DownloadContext> = {}): DownloadContext {
  return {
    project,
    now: () => clock,
    dispatcher: agent,
    sleep: () => Promise.resolve(),
    random: () => 0.5,
    ...over,
  };
}
const input = (over: Record<string, unknown> = {}) => ({
  attemptId: 'A1',
  url: `${HOST}/v.mp4?sig=SECRET`,
  relPath: REL,
  role: 'take' as const,
  ...over,
});
const codeOf = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    if (e instanceof KineErrorException) return e.kine.code;
    throw e;
  }
  return 'none';
};

describe('downloadAsset', () => {
  it('moves the shot stage to awaiting_confirmation in the commit that marks the take ready (ST-05)', async () => {
    project.db.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('C1','N1','shot_video','SH1')").run();
    project.db.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('SH1','S1','a','Sh001',4,'{}')").run();
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, Buffer.from('x'.repeat(50)), { headers: { 'content-length': '50' } });
    await downloadAsset(ctxOf(), input());
    expect(project.db.sqlite.prepare("SELECT status FROM stage_record WHERE subject_id='SH1' AND stage='shot'").get()).toEqual({ status: 'awaiting_confirmation' });
  });

  it('streams to .part, verifies, renames, hashes incrementally and marks the asset and attempt ready', async () => {
    seedAttempt();
    const body = Buffer.from('x'.repeat(5000));
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, body, { headers: { 'content-length': String(body.length) } });
    const r = await downloadAsset(ctxOf(), input());
    expect(r.sha256).toBe(sha(body));
    expect(r.sizeBytes).toBe(5000);
    expect(readFileSync(abs())).toEqual(body);
    expect(existsSync(abs() + '.part')).toBe(false);
    const a = assetRow()!;
    expect(a).toMatchObject({ state: 'ready', sha256: sha(body), size_bytes: 5000, role: 'take', kind: 'video' });
    expect(attemptState()).toBe('ready');
    const take = project.db.sqlite.prepare("SELECT status, output_asset_id FROM take WHERE id='T1'").get() as { status: string; output_asset_id: string };
    expect(take).toEqual({ status: 'ready', output_asset_id: a.id });
    const states = events.filter((e) => e.type === 'asset.updated').map((e) => (e.data as { state?: string }).state);
    expect(states[0]).toBe('downloading'); // node-first: the asset row exists before bytes flow
    expect(states.at(-1)).toBe('ready');
  });

  it('works without Content-Length (chunked) and runs the injected probe on the .part before the rename', async () => {
    seedAttempt();
    const seen: { file: string; finalExists: boolean }[] = [];
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'hello');
    await downloadAsset(
      ctxOf({
        probe: (file) => {
          seen.push({ file, finalExists: existsSync(abs()) });
          return Promise.resolve({ mime: 'video/mp4', width: 1280, height: 720, durationMs: 5000 });
        },
      }),
      input(),
    );
    expect(seen).toEqual([{ file: join(realpathSync(project.root), REL + '.part'), finalExists: false }]);
    const row = project.db.sqlite.prepare('SELECT mime, width, height, duration_ms FROM asset WHERE rel_path = ?').get(REL);
    expect(row).toEqual({ mime: 'video/mp4', width: 1280, height: 720, duration_ms: 5000 });
  });

  it('refuses a non-https URL before touching disk or the database', async () => {
    seedAttempt();
    expect(await codeOf(downloadAsset(ctxOf(), input({ url: 'http://cdn.example/v.mp4' })))).toBe('invalid_request');
    expect(assetRow()).toBeUndefined();
    expect(existsSync(abs() + '.part')).toBe(false);
  });

  it('rejects a relPath that escapes the project folder', async () => {
    seedAttempt();
    expect(await codeOf(downloadAsset(ctxOf(), input({ relPath: '../evil.mp4' })))).toBe('invalid_request');
  });

  it('size mismatch against Content-Length keeps no bad file and retries until it matches', async () => {
    seedAttempt();
    const good = Buffer.from('y'.repeat(100));
    // first answer is longer than it declares: size check fails, part is discarded
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, Buffer.from('z'.repeat(150)), { headers: { 'content-length': '100' } });
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, good, { headers: { 'content-length': '100' } });
    const waits: number[] = [];
    const r = await downloadAsset(ctxOf({ sleep: (ms) => (waits.push(ms), Promise.resolve()) }), input());
    expect(r.sha256).toBe(sha(good));
    expect(waits).toHaveLength(1);
    expect(attemptState()).toBe('ready');
  });

  it('size mismatch against expectedBytes is retried and ends download_failed after 5 retries, keeping the asset failed', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'short').times(6);
    const waits: number[] = [];
    const code = await codeOf(downloadAsset(ctxOf({ sleep: (ms) => (waits.push(ms), Promise.resolve()) }), input({ expectedBytes: 99 })));
    expect(code).toBe('download_failed');
    expect(waits).toHaveLength(5); // 1 try + 5 retries (09)
    expect(assetRow()!.state).toBe('failed');
    expect(existsSync(abs())).toBe(false);
    expect(attemptState()).toBe('downloading'); // 04 §3 has no fail edge from downloading; user Retry re-enters it
  });

  it('backs off with full jitter capped at 60 s: random(0, min(60 s, 2 s x 2^n)) (07 §7)', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(500, 'no').times(6);
    const waits: number[] = [];
    await codeOf(downloadAsset(ctxOf({ random: () => 0.5, sleep: (ms) => (waits.push(ms), Promise.resolve()) }), input()));
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000]);
  });

  it('emits retry_download events with the error while retrying', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(503, 'busy');
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'ok');
    await downloadAsset(ctxOf(), input());
    const retry = events.find((e) => e.type === 'attempt.updated' && (e.data as { error?: { code: string } | null }).error?.code === 'download_failed');
    expect(retry).toBeDefined();
    expect((retry!.data as { state: string }).state).toBe('downloading');
  });

  it('resumes with Range when a .part exists and the server answers 206', async () => {
    seedAttempt();
    const full = Buffer.from('0123456789'.repeat(10));
    mkdirSync(join(project.root, 'scenes/S001_a/SH01/takes'), { recursive: true });
    writeFileSync(abs() + '.part', full.subarray(0, 40));
    let range: string | undefined;
    agent
      .get(HOST)
      .intercept({ path: /^\/v\.mp4/ })
      .reply((opts) => {
        range = (opts.headers as Record<string, string>).range;
        return { statusCode: 206, data: full.subarray(40), responseOptions: { headers: { 'content-range': 'bytes 40-99/100', 'content-length': '60' } } };
      });
    const r = await downloadAsset(ctxOf(), input());
    expect(range).toBe('bytes=40-');
    expect(readFileSync(abs())).toEqual(full);
    expect(r.sha256).toBe(sha(full)); // hash covers the pre-existing part too
  });

  it('restarts from zero when the server answers 200 to a Range request', async () => {
    seedAttempt();
    const full = Buffer.from('abcdefghij'.repeat(10));
    mkdirSync(join(project.root, 'scenes/S001_a/SH01/takes'), { recursive: true });
    writeFileSync(abs() + '.part', 'STALE-BYTES');
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, full, { headers: { 'content-length': '100' } });
    const r = await downloadAsset(ctxOf(), input());
    expect(readFileSync(abs())).toEqual(full);
    expect(r.sha256).toBe(sha(full));
  });

  it('discards the .part and restarts when the server answers 416', async () => {
    seedAttempt();
    mkdirSync(join(project.root, 'scenes/S001_a/SH01/takes'), { recursive: true });
    writeFileSync(abs() + '.part', 'junk');
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(416, '');
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'fresh');
    await downloadAsset(ctxOf(), input());
    expect(readFileSync(abs(), 'utf8')).toBe('fresh');
  });

  it('retries a transport error and succeeds', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).replyWithError(Object.assign(new Error('reset'), { code: 'ECONNRESET' }));
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'ok');
    await downloadAsset(ctxOf(), input());
    expect(readFileSync(abs(), 'utf8')).toBe('ok');
  });

  it('a corrupt file (probe throws) is discarded and retried', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'bad');
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'good');
    let n = 0;
    await downloadAsset(
      ctxOf({ probe: (f) => (n++ === 0 ? Promise.reject(new Error('moov atom not found')) : Promise.resolve(void f)) }),
      input(),
    );
    expect(readFileSync(abs(), 'utf8')).toBe('good');
  });

  it('asks for a fresh URL before each retry and uses it', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: '/old.mp4' }).reply(500, 'x');
    agent.get(HOST).intercept({ path: '/new.mp4' }).reply(200, 'new');
    const asked: string[] = [];
    await downloadAsset(
      ctxOf({ refreshUrl: (id) => (asked.push(id), Promise.resolve(`${HOST}/new.mp4`)) }),
      input({ url: `${HOST}/old.mp4` }),
    );
    expect(asked).toEqual(['A1']);
    expect(readFileSync(abs(), 'utf8')).toBe('new');
  });

  it('refuses a refreshed URL that is not https', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: '/old.mp4' }).reply(500, 'x');
    const code = await codeOf(downloadAsset(ctxOf({ refreshUrl: () => Promise.resolve('http://cdn.example/new.mp4') }), input({ url: `${HOST}/old.mp4` })));
    expect(code).toBe('invalid_request');
  });

  it('403/404/410 are retryable failures that ask for a fresh URL, not expiry (Q-1-94)', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: '/old.mp4' }).reply(403, 'denied');
    agent.get(HOST).intercept({ path: '/new.mp4' }).reply(200, 'new');
    const asked: string[] = [];
    await downloadAsset(ctxOf({ refreshUrl: (id) => (asked.push(id), Promise.resolve(`${HOST}/new.mp4`)) }), input({ url: `${HOST}/old.mp4` }));
    expect(asked).toEqual(['A1']);
    expect(attemptState()).toBe('ready');
  });

  it('403 on every try ends download_failed (not lost) when no fresh URL arrives', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(404, 'gone').times(6);
    expect(await codeOf(downloadAsset(ctxOf(), input()))).toBe('download_failed');
    expect(attemptState()).toBe('downloading');
    expect(assetRow()!.state).toBe('failed');
  });

  it('a thrown refreshUrl counts as one retryable failure and keeps the old URL', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(500, 'x');
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'ok');
    let calls = 0;
    await downloadAsset(ctxOf({ refreshUrl: () => (calls++, Promise.reject(new Error('status down'))) }), input());
    expect(calls).toBe(1);
    expect(readFileSync(abs(), 'utf8')).toBe('ok');
  });

  it('a refreshUrl that always throws still ends download_failed (failures are bounded)', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(500, 'x').persist();
    const code = await codeOf(downloadAsset(ctxOf({ refreshUrl: () => Promise.reject(new Error('down')) }), input()));
    expect(code).toBe('download_failed');
    expect(assetRow()!.state).toBe('failed');
  });

  it('accepts at most 5 URL swaps per download, then keeps the current URL', async () => {
    seedAttempt();
    const requested: string[] = [];
    agent
      .get(HOST)
      .intercept({ path: /^\/u\d+\.mp4/ })
      .reply((o) => (requested.push(o.path), { statusCode: 500, data: 'x' }))
      .persist();
    let n = 0;
    await codeOf(
      downloadAsset(ctxOf({ maxRetries: 9, refreshUrl: () => Promise.resolve(`${HOST}/u${++n}.mp4`) }), input({ url: `${HOST}/u0.mp4` })),
    );
    expect(new Set(requested)).toEqual(new Set(['/u0.mp4', '/u1.mp4', '/u2.mp4', '/u3.mp4', '/u4.mp4', '/u5.mp4']));
    expect(requested.at(-1)).toBe('/u5.mp4');
  });

  it('a provider that reports the result expired during refresh makes it lost', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(500, 'x');
    expect(await codeOf(downloadAsset(ctxOf({ refreshUrl: () => Promise.resolve('expired') }), input()))).toBe('result_expired');
    expect(attemptState()).toBe('lost');
  });

  it('a URL past urlExpiresAt is lost without a request', async () => {
    seedAttempt();
    expect(await codeOf(downloadAsset(ctxOf(), input({ urlExpiresAt: clock - 1 })))).toBe('result_expired');
    expect(attemptState()).toBe('lost');
  });

  it('caps tries per URL at 10 (Seedance 100-download limit, 07 §9) then expires', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(500, 'x').persist();
    const urlTries = new Map<string, number>([[`${HOST}/v.mp4?sig=SECRET`, 9]]);
    expect(await codeOf(downloadAsset(ctxOf({ urlTries }), input()))).toBe('result_expired');
    expect(attemptState()).toBe('lost');
  });

  it('the pool owns the per-URL counter: it survives re-entry (user Retry) and fires the cap', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(500, 'x').persist();
    const d = createDownloader();
    // 6 tries (1 + 5 retries) per call: the second call reaches 10 on its 5th try
    expect(await codeOf(d.download(ctxOf(), input()))).toBe('download_failed');
    expect(await codeOf(d.download(ctxOf(), input()))).toBe('result_expired');
    expect(attemptState()).toBe('lost');
  });

  it('emits volatile download.progress during a download and never persists it', async () => {
    seedAttempt();
    const types: string[] = [];
    const orig = project.events.emitVolatile.bind(project.events);
    project.events.emitVolatile = ((type: string, id: string, d: never) => (types.push(type), orig(type as 'download.progress', id, d))) as typeof project.events.emitVolatile;
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'abc', { headers: { 'content-length': '3' } });
    await downloadAsset(ctxOf(), input());
    expect(types).toEqual(['download.progress']);
    const persisted = project.db.sqlite.prepare("SELECT COUNT(*) AS n FROM event WHERE type = 'download.progress'").get() as { n: number };
    expect(persisted.n).toBe(0);
  });

  it('a 3xx is a non-retryable download_failed (redirects are not followed)', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(302, '', { headers: { location: 'https://other.example/v.mp4' } });
    const waits: number[] = [];
    expect(await codeOf(downloadAsset(ctxOf({ sleep: (ms) => (waits.push(ms), Promise.resolve()) }), input()))).toBe('download_failed');
    expect(waits).toEqual([]);
    expect(assetRow()!.state).toBe('failed');
  });

  it('refuses a symlinked .part without writing through it', async () => {
    seedAttempt();
    const outside = join(dir, 'outside.txt');
    writeFileSync(outside, 'precious');
    mkdirSync(join(project.root, 'scenes/S001_a/SH01/takes'), { recursive: true });
    symlinkSync(outside, abs() + '.part');
    expect(await codeOf(downloadAsset(ctxOf(), input()))).toBe('download_failed');
    expect(readFileSync(outside, 'utf8')).toBe('precious');
  });

  it('error_json carries fixed messages only, never fs paths', async () => {
    seedAttempt();
    mkdirSync(abs() + '.part', { recursive: true }); // a directory where the file should go: fs errors name the path
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'data').persist();
    await codeOf(downloadAsset(ctxOf(), input()));
    const raw = (project.db.sqlite.prepare("SELECT error_json FROM attempt WHERE id='A1'").get() as { error_json: string }).error_json;
    expect(raw).toContain('download_failed');
    expect(raw).not.toContain(dir);
    expect(raw).not.toContain('EISDIR');
    expect(JSON.stringify(events)).not.toContain(dir);
  });

  it('does not log or emit the URL (memory only)', async () => {
    seedAttempt();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, 'ok');
    await downloadAsset(ctxOf(), input());
    expect(JSON.stringify(events)).not.toContain('SECRET');
    const rows = JSON.stringify(project.db.sqlite.prepare('SELECT * FROM asset').all());
    expect(rows).not.toContain('SECRET');
  });

  it('a crash mid-download leaves the .part in place and the final file absent', async () => {
    seedAttempt();
    const ac = new AbortController();
    agent.get(HOST).intercept({ path: /^\/v\.mp4/ }).reply(200, Buffer.from('q'.repeat(2000)), { headers: { 'content-length': '2000' } });
    const p = downloadAsset(
      ctxOf({
        signal: ac.signal,
        probe: () => {
          ac.abort(); // simulate the process going away right before the commit
          return Promise.reject(new Error('process gone'));
        },
      }),
      input(),
    );
    await expect(p).rejects.toThrow();
    expect(existsSync(abs() + '.part')).toBe(true);
    expect(existsSync(abs())).toBe(false);
    expect(assetRow()!.state).toBe('downloading');
    expect(attemptState()).toBe('downloading');
  });

  it('a non-take role downloads as an asset without touching the attempt (last frame keyframe)', async () => {
    seedAttempt();
    const rel = 'scenes/S001_a/SH01/takes/T01_last.png';
    agent.get(HOST).intercept({ path: /^\/last\.png/ }).reply(200, 'png');
    await downloadAsset(ctxOf(), input({ url: `${HOST}/last.png`, relPath: rel, role: 'keyframe' }));
    expect(assetRow(rel)).toMatchObject({ state: 'ready', role: 'keyframe', kind: 'image' });
    expect(attemptState()).toBe('downloading');
  });

  it('rejects an unknown attempt and a take download whose attempt is not downloading', async () => {
    expect(await codeOf(downloadAsset(ctxOf(), input({ attemptId: 'nope' })))).toBe('invalid_request');
    seedAttempt('generating');
    expect(await codeOf(downloadAsset(ctxOf(), input()))).toBe('invalid_request');
  });
});

describe('createProgressThrottle (07 §4)', () => {
  it('with a clock advancing 100 ms per chunk, 20 chunks give fewer than 20 ticks, each at least 500 ms apart', () => {
    let t = 0;
    const stamps: number[] = [];
    const tick = createProgressThrottle(() => t, 500, () => stamps.push(t));
    for (let i = 0; i < 20; i++) {
      t += 100;
      tick();
    }
    expect(stamps.length).toBeGreaterThanOrEqual(2);
    expect(stamps.length).toBeLessThan(20);
    for (let i = 1; i < stamps.length; i++) expect(stamps[i]! - stamps[i - 1]!).toBeGreaterThanOrEqual(500);
  });
});

describe('Downloader pool', () => {
  it('runs at most 4 downloads at once per project and drains the queue', async () => {
    let running = 0;
    let peak = 0;
    const release: (() => void)[] = [];
    const d = createDownloader({
      run: async () => {
        running++;
        peak = Math.max(peak, running);
        await new Promise<void>((r) => release.push(r));
        running--;
        return { assetId: 'a', relPath: 'x', sha256: '', sizeBytes: 0 };
      },
    });
    const all = Array.from({ length: 7 }, () => d.download(ctxOf(), input()));
    await new Promise((r) => setTimeout(r, 10));
    expect(running).toBe(4);
    while (release.length > 0 || running > 0) {
      release.shift()?.();
      await new Promise((r) => setTimeout(r, 1));
    }
    await Promise.all(all);
    expect(peak).toBe(4);
  });

  it('abortProject aborts in-flight and queued downloads', async () => {
    seedAttempt();
    const d = createDownloader({
      maxPerProject: 1,
      run: (c) => new Promise((_, rej) => c.signal?.addEventListener('abort', () => rej(new Error('aborted')))),
    });
    const a = d.download(ctxOf(), input());
    const b = d.download(ctxOf(), input());
    d.abortProject(project.id);
    await expect(a).rejects.toThrow();
    await expect(b).rejects.toThrow();
  });
});

describe('cleanStrayParts (10 §4 startup)', () => {
  it('deletes .part files without an in-flight download and keeps those of a downloading attempt', () => {
    seedAttempt();
    const dirAbs = join(project.root, 'scenes/S001_a/SH01/takes');
    mkdirSync(dirAbs, { recursive: true });
    writeFileSync(abs() + '.part', 'keep');
    writeFileSync(join(dirAbs, 'stray.mp4.part'), 'drop');
    project.db.sqlite
      .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES ('AS1','video','take',?, 'downloading','generated',1)")
      .run(REL);
    const removed = cleanStrayParts(project);
    expect(removed).toBe(1);
    expect(readdirSync(dirAbs).sort()).toEqual(['T01.mp4.part']);
  });

  it('deletes the .part of an attempt that is no longer downloading', () => {
    seedAttempt('lost');
    const dirAbs = join(project.root, 'scenes/S001_a/SH01/takes');
    mkdirSync(dirAbs, { recursive: true });
    writeFileSync(abs() + '.part', 'x');
    project.db.sqlite
      .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES ('AS1','video','take',?, 'downloading','generated',1)")
      .run(REL);
    expect(cleanStrayParts(project)).toBe(1);
  });
});
