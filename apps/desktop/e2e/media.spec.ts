import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

// 1.30: app-media:// by asset id with Range (03 §7, 14 §6). Needs a real H.264 file, made with the
// project's ffmpeg build from KINE_FFMPEG_DIR (Q-1-41); skipped visibly when it is not set.
const ffmpegDir = process.env['KINE_FFMPEG_DIR'] ?? '';
test.skip(ffmpegDir === '', 'KINE_FFMPEG_DIR is not set (e.g. .spike-out/ffmpeg/darwin-x64): no lavfi test video');

// No @types/better-sqlite3 in this package: a minimal local shape for the seed insert.
interface SeedDb {
  pragma(s: string): unknown;
  prepare(sql: string): { run(...a: unknown[]): unknown };
  close(): void;
}
const Database = createRequire(import.meta.url)('better-sqlite3') as new (file: string) => SeedDb;

let app: ElectronApplication;
let page: Page;
let dataDir: string;

async function command(type: string, payload: unknown): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 10_000);
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            clearTimeout(timer);
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind: 'command', id, clientId: 'local-desktop', stream: 'app', type, payload, sentAt: Date.now() });
      }),
    { id, type, payload },
  );
}

function makeVideo(out: string): void {
  const bin = path.join(ffmpegDir, 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  const encoder = process.platform === 'win32' ? 'h264_mf' : 'h264_videotoolbox';
  const r = spawnSync(
    bin,
    ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=24:duration=2', '-c:v', encoder, '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
    { encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr}`);
}

let projectId: string;
let projectRoot: string;

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'media-'));
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...env, KINE_USER_DATA: dataDir } });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');

  const created = await command('project.create', { name: 'Media', root: path.join(dataDir, 'projects') });
  expect(created.ok, JSON.stringify(created.error)).toBe(true);
  const data = created.data as { id: string; absPath: string };
  projectId = data.id;
  projectRoot = data.absPath;
  const opened = await command('project.open', { id: projectId });
  expect(opened.ok, JSON.stringify(opened.error)).toBe(true);

  // Seed: a 2 s lavfi file copied into the project + a `ready` asset row (WAL, busy_timeout: the engine holds the db).
  makeVideo(path.join(projectRoot, 'imports', 'seed.mp4'));
  const db = new Database(path.join(projectRoot, 'project.db'));
  db.pragma('busy_timeout = 5000');
  db.prepare(
    "INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('seedvideo','video','import','imports/seed.mp4','ready','imported','video/mp4',1)",
  ).run();
  db.prepare(
    "INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('escape','video','import','../outside.mp4','ready','imported','video/mp4',1)",
  ).run();
  db.close();
  fs.writeFileSync(path.join(path.dirname(projectRoot), 'outside.mp4'), 'secret');
});

test.afterEach(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('a <video> plays and seeks through app-media:// with 206, no path in any response', async () => {
  const seen: { url: string; status: number; headers: Record<string, string> }[] = [];
  page.on('response', (res) => {
    if (res.url().startsWith('app-media://')) void res.allHeaders().then((h) => seen.push({ url: res.url(), status: res.status(), headers: h }));
  });
  const url = `app-media://p/${projectId}/seedvideo`;
  const result = await page.evaluate(async (src) => {
    const v = document.createElement('video');
    v.muted = true;
    v.preload = 'auto';
    document.body.append(v);
    const once = (ev: string) => new Promise<void>((res, rej) => {
      v.addEventListener(ev, () => res(), { once: true });
      v.addEventListener('error', () => rej(new Error(`video error ${v.error?.code}`)), { once: true });
    });
    v.src = src;
    await once('loadedmetadata');
    const duration = v.duration;
    v.currentTime = 1.5;
    await once('seeked');
    return { duration, at: v.currentTime };
  }, url);
  expect(result.duration).toBeGreaterThan(1.5);
  expect(result.at).toBeGreaterThan(1.4);
  await expect.poll(() => seen.filter((s) => s.status === 206).length).toBeGreaterThan(0);
  for (const s of seen.filter((x) => x.status === 206)) {
    expect(s.headers['content-range']).toMatch(/^bytes \d+-\d+\/\d+$/);
    expect(s.headers['accept-ranges']).toBe('bytes');
  }
  const blob = JSON.stringify(seen);
  expect(blob).not.toContain(dataDir);
  expect(blob).not.toContain(projectRoot);
});

test('404/403/416 rules hold in the app and leak no path', async () => {
  const probe = (u: string, range?: string) =>
    app.evaluate(
      async ({ net }, a) => {
        const r = await net.fetch(a.u, a.range ? { headers: { Range: a.range } } : {});
        const body = r.status >= 400 && r.status !== 416 ? await r.text() : (await r.body?.cancel(), '');
        return { status: r.status, headers: [...r.headers.entries()], body };
      },
      { u, range },
    );
  const base = `app-media://p/${projectId}`;
  const ok = await probe(`${base}/seedvideo`, 'bytes=0-9');
  expect(ok.status).toBe(206);
  expect(Object.fromEntries(ok.headers)['content-range']).toMatch(/^bytes 0-9\/\d+$/);
  const unsat = await probe(`${base}/seedvideo`, 'bytes=999999999-');
  expect(unsat.status).toBe(416);
  expect(Object.fromEntries(unsat.headers)['content-range']).toMatch(/^bytes \*\/\d+$/);
  const cases: [string, number][] = [
    [`${base}/nope`, 404],
    [`${base}/constructor`, 404],
    [`${base}/__proto__`, 404],
    [`app-media://p/constructor/seedvideo`, 404],
    [`app-media://p/${testUlid()}/seedvideo`, 404],
    [`${base}/escape`, 403],
  ];
  for (const [u, status] of cases) {
    const r = await probe(u);
    expect(r.status, u).toBe(status);
    expect(Object.fromEntries(r.headers)['cache-control'], u).toBe('no-store');
    expect(r.body, u).toBe(status === 403 ? 'forbidden' : 'not found');
    expect(JSON.stringify(r)).not.toContain(dataDir);
  }
});
