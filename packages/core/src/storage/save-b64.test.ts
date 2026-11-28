// saveB64ToAsset (Task 2.05; 07 §9 "Sync images", 10 §4): b64_json decoded to `.part` -> fsync -> rename -> fsync(dir) -> ready.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { Event } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { KineErrorException } from '../errors';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { decodedSizeBound, MAX_B64_IMAGE_BYTES, saveB64ToAsset } from './save-b64';
import { randomBytes } from 'node:crypto';

const migrations = resolve(__dirname, '../../../../migrations');
const REL = 'sheets/characters/ali/default/sheet_v01.png';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const B64 = PNG.toString('base64');

let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let events: Event[];
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-b64-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => 5_000 },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
  project = svc.open(svc.create({ name: 'Film', root: join(dir, 'p') }).id);
  project.db.sqlite.pragma('foreign_keys = OFF');
  events = [];
  project.events.on('asset.updated', (e) => void events.push(e));
  project.events.on('attempt.updated', (e) => void events.push(e));
  project.events.on('take.upserted', (e) => void events.push(e));
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

function seed(state = 'submitting'): void {
  project.db.sqlite.prepare('INSERT INTO take (id, card_id, number, variant_index, kind, request_json, status, created_at) VALUES (?,?,?,?,?,?,?,?)').run('T1', 'C1', 1, 0, 'standard', JSON.stringify({ relPath: REL }), state, 1);
  project.db.sqlite.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES ('A1','T1',1,'user',?,1)").run(state);
}
const ctx = () => ({ project, now: () => 5_000 });
const input = (over: Record<string, unknown> = {}) => ({ attemptId: 'A1', b64: B64, relPath: REL, role: 'sheet' as const, mime: 'image/png', ...over });
const row = (sql: string) => project.db.sqlite.prepare(sql).get() as Record<string, unknown>;
const codeOf = async (fn: () => Promise<unknown>): Promise<string> => {
  try {
    await fn();
  } catch (e) {
    if (e instanceof KineErrorException) return e.kine.code;
    throw e;
  }
  return 'none';
};

describe('saveB64ToAsset', () => {
  it('decodes to the final path, hashes, and marks the asset, attempt and take ready (sync_ready)', async () => {
    seed();
    const out = await saveB64ToAsset(ctx(), input());
    const abs = join(project.root, REL);
    expect(readFileSync(abs).equals(PNG)).toBe(true);
    expect(out).toMatchObject({ relPath: REL, sizeBytes: PNG.length, sha256: createHash('sha256').update(PNG).digest('hex') });
    expect(row(`SELECT * FROM asset WHERE id = '${out.assetId}'`)).toMatchObject({ kind: 'image', role: 'sheet', rel_path: REL, state: 'ready', origin: 'generated', mime: 'image/png', size_bytes: PNG.length, sha256: out.sha256 });
    expect(row("SELECT * FROM attempt WHERE id = 'A1'")).toMatchObject({ state: 'ready', finished_at: 5_000, error_json: null });
    expect(row("SELECT * FROM take WHERE id = 'T1'")).toMatchObject({ status: 'ready', output_asset_id: out.assetId, finished_at: 5_000 });
    expect(existsSync(`${abs}.part`)).toBe(false);
    expect(readdirSync(dirname(abs))).toEqual(['sheet_v01.png']);
  });

  it('creates the asset row (state downloading) before the file exists: node-first', async () => {
    seed();
    let sawRow: string | undefined;
    project.events.on('asset.updated', (e) => {
      if ((e.data as { state?: string }).state === 'downloading') sawRow = String(existsSync(join(project.root, REL)));
    });
    await saveB64ToAsset(ctx(), input());
    expect(sawRow).toBe('false');
    expect(events.filter((e) => e.type === 'asset.updated').map((e) => (e.data as { state: string }).state)).toEqual(['downloading', 'ready']);
    expect(events.find((e) => e.type === 'attempt.updated')?.data).toMatchObject({ state: 'ready' });
  });

  it('never puts the image bytes in an event', async () => {
    seed();
    await saveB64ToAsset(ctx(), input());
    expect(JSON.stringify(events)).not.toContain(B64.slice(0, 40));
  });

  it('is idempotent for a path that is already ready on disk', async () => {
    seed();
    const a = await saveB64ToAsset(ctx(), input());
    project.db.sqlite.prepare("UPDATE attempt SET state='submitting' WHERE id='A1'").run();
    const b = await saveB64ToAsset(ctx(), input());
    expect(b.assetId).toBe(a.assetId);
  });

  it.each([['empty', ''], ['not base64', '%%%not-base64%%%']])('%s payload: asset failed, attempt failed with download_failed, no file', async (_n, b64) => {
    seed();
    expect(await codeOf(() => saveB64ToAsset(ctx(), input({ b64 })))).toBe('download_failed');
    expect(row(`SELECT state FROM asset WHERE rel_path = '${REL}'`).state).toBe('failed');
    expect(row("SELECT state, error_json FROM attempt WHERE id = 'A1'")).toMatchObject({ state: 'failed' });
    expect(JSON.parse(String(row("SELECT error_json FROM attempt WHERE id = 'A1'").error_json)).code).toBe('download_failed');
    expect(row("SELECT status FROM take WHERE id = 'T1'").status).toBe('failed');
    expect(existsSync(join(project.root, REL))).toBe(false);
    expect(existsSync(`${join(project.root, REL)}.part`)).toBe(false);
  });

  it('refuses an unknown attempt and one that is not submitting (nothing to fail)', async () => {
    seed('generating');
    expect(await codeOf(() => saveB64ToAsset(ctx(), input()))).toBe('invalid_request');
    expect(row("SELECT state FROM attempt WHERE id = 'A1'").state).toBe('generating');
    expect(await codeOf(() => saveB64ToAsset(ctx(), input({ attemptId: 'nope' })))).toBe('invalid_request');
  });

  it('a path that escapes the project fails the attempt at once with download_failed (Q-2-73), no asset, no file', async () => {
    seed();
    expect(await codeOf(() => saveB64ToAsset(ctx(), input({ relPath: '../escape.png' })))).toBe('download_failed');
    expect(row("SELECT state FROM attempt WHERE id = 'A1'").state).toBe('failed');
    expect(JSON.parse(String(row("SELECT error_json FROM attempt WHERE id = 'A1'").error_json)).code).toBe('download_failed');
    expect(row("SELECT status FROM take WHERE id = 'T1'").status).toBe('failed');
    expect(project.db.sqlite.prepare('SELECT count(*) AS n FROM asset').get()).toEqual({ n: 0 });
    expect(existsSync(join(dir, 'escape.png'))).toBe(false);
  });

  it('over the size cap: download_failed, nothing written, no asset, the attempt fails (Q-2-73)', async () => {
    seed();
    const over = 'A'.repeat(Math.ceil(((MAX_B64_IMAGE_BYTES + 1) * 4) / 3) + 4);
    expect(decodedSizeBound(over.length)).toBeGreaterThan(MAX_B64_IMAGE_BYTES);
    expect(await codeOf(() => saveB64ToAsset(ctx(), input({ b64: over })))).toBe('download_failed');
    expect(row("SELECT state FROM attempt WHERE id = 'A1'").state).toBe('failed');
    expect(project.db.sqlite.prepare('SELECT count(*) AS n FROM asset').get()).toEqual({ n: 0 });
    expect(existsSync(join(project.root, REL))).toBe(false);
    expect(existsSync(`${join(project.root, REL)}.part`)).toBe(false);
  });

  it('exactly at the cap is accepted by the size check', () => {
    expect(decodedSizeBound(Math.floor((MAX_B64_IMAGE_BYTES * 4) / 3))).toBeLessThanOrEqual(MAX_B64_IMAGE_BYTES);
  });

  it('decodes a multi-chunk image (3.5 MiB, line-wrapped) byte for byte', async () => {
    seed();
    const big = randomBytes(3_500_000);
    const wrapped = big.toString('base64').replace(/(.{76})/g, '$1\n');
    const out = await saveB64ToAsset(ctx(), input({ b64: wrapped }));
    expect(readFileSync(join(project.root, REL)).equals(big)).toBe(true);
    expect(out.sha256).toBe(createHash('sha256').update(big).digest('hex'));
    expect(out.sizeBytes).toBe(big.length);
  });

  it('padding followed by more data in a later chunk is invalid (no partial image kept)', async () => {
    seed();
    const b64 = 'A'.repeat(1 << 20) + 'AA==' + 'A'.repeat(1 << 20);
    expect(await codeOf(() => saveB64ToAsset(ctx(), input({ b64 })))).toBe('download_failed');
    expect(existsSync(join(project.root, REL))).toBe(false);
    expect(existsSync(`${join(project.root, REL)}.part`)).toBe(false);
  });

  it('does not write through a symlinked .part (fails the asset)', async () => {
    seed();
    const abs = join(project.root, REL);
    mkdirSync(dirname(abs), { recursive: true });
    symlinkSync(join(dir, 'victim'), `${abs}.part`);
    expect(await codeOf(() => saveB64ToAsset(ctx(), input()))).toBe('download_failed');
    expect(existsSync(join(dir, 'victim'))).toBe(false);
  });

  it('runs the downloader probe on the .part before the commit and stores width/height', async () => {
    seed();
    let probed: string | undefined;
    const probe = async (f: string) => ((probed = f), { width: 2560, height: 1440, codec: 'png' });
    const out = await saveB64ToAsset({ ...ctx(), probe }, input());
    expect(probed?.endsWith(`${REL}.part`)).toBe(true);
    expect(row(`SELECT width, height, codec FROM asset WHERE id = '${out.assetId}'`)).toEqual({ width: 2560, height: 1440, codec: 'png' });
    expect(events.find((e) => e.type === 'asset.updated' && (e.data as { state?: string }).state === 'ready')?.data).toMatchObject({ width: 2560, height: 1440 });
  });

  it('a failing media check fails the asset and the attempt and leaves no file', async () => {
    seed();
    expect(await codeOf(() => saveB64ToAsset({ ...ctx(), probe: async () => Promise.reject(new Error('not an image')) }, input()))).toBe('download_failed');
    expect(row(`SELECT state FROM asset WHERE rel_path = '${REL}'`).state).toBe('failed');
    expect(row("SELECT state FROM attempt WHERE id = 'A1'").state).toBe('failed');
    expect(existsSync(join(project.root, REL))).toBe(false);
    expect(existsSync(`${join(project.root, REL)}.part`)).toBe(false);
  });
});
