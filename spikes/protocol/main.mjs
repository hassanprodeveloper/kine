// S3.4 spike: app-media:// range playback in Electron. Throwaway; never imported by the app.
// Run: pnpm exec electron main.mjs --bench   (from spikes/protocol)
import { app, BrowserWindow, protocol, net, ipcMain } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { parseRange, resolveContained, lookupAsset } from './range.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = process.env.KINE_SPIKE_OUT;
if (!out) {
  console.error('KINE_SPIKE_OUT is not set');
  process.exit(2);
}
const work = path.join(out, 'protocol');
const bench = process.argv.includes('--bench');

// Isolated profile (brief: --user-data-dir under $KINE_SPIKE_OUT/protocol/profile).
app.setPath('userData', path.join(work, 'profile'));

// 03 §7: registered before `ready`, no bypassCSP.
// The UI is served from a separate `app://` scheme with the real app's privileges (12 §3: standard, secure,
// supportFetchAPI; no bypassCSP), so media/fetch to app-media:// are genuinely cross-origin under the production CSP.
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'app-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } },
]);

// Fixed spike asset map: app-media://p/<projectId>/<assetId> (03:151). In the app this is media.resolve.
const PROJECT_ROOT = path.join(work, 'project');
const PROJECTS = {
  spike: {
    root: PROJECT_ROOT,
    assets: {
      video: { rel: 'assets/video.mp4', mime: 'video/mp4' },
      // path-containment fixtures (12 §7): symlink and ../ pointing outside the root
      link: { rel: 'assets/link.txt', mime: 'text/plain' },
      traversal: { rel: '../outside.txt', mime: 'text/plain' },
      ghost: { rel: 'assets/ghost.mp4', mime: 'video/mp4' }, // known id, file missing
      dir: { rel: 'assets', mime: 'video/mp4' }, // known id, path is a directory (must not stream)
    },
  },
};

function setupFixtures() {
  fs.mkdirSync(path.join(PROJECT_ROOT, 'assets'), { recursive: true });
  const src = path.join(work, 'big.mp4');
  const dst = path.join(PROJECT_ROOT, 'assets', 'video.mp4');
  if (!fs.existsSync(src)) throw new Error(`missing ${src}; run: node spikes/protocol/make-video.ts`);
  // hard link: a real file inside the project root (a symlink out to work/ would be, rightly, rejected)
  if (!fs.existsSync(dst)) fs.linkSync(src, dst);
  fs.writeFileSync(path.join(work, 'outside.txt'), 'secret outside project root');
  const link = path.join(PROJECT_ROOT, 'assets', 'link.txt');
  fs.rmSync(link, { force: true });
  fs.symlinkSync(path.join('..', '..', 'outside.txt'), link);
}

// 12 §3 production CSP, verbatim (also in index.html as the meta fallback).
const CSP = [
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';",
  "img-src 'self' app-media: data: blob:; media-src 'self' app-media: blob:;",
  "connect-src 'self'; font-src 'self'; object-src 'none'; frame-src 'none';",
  "base-uri 'none'; form-action 'none'",
].join(' ');
const UI_FILES = { 'index.html': 'text/html', 'renderer.js': 'text/javascript' };

// app://spike/<file>: the spike UI (stands in for the real app bundle origin).
function handleApp(request) {
  const url = new URL(request.url);
  const name = url.pathname.slice(1);
  const known = url.hostname === 'spike' && Object.hasOwn(UI_FILES, name);
  const res = known
    ? new Response(fs.readFileSync(path.join(here, name)), { status: 200, headers: { 'Content-Type': UI_FILES[name], 'Content-Security-Policy': CSP, 'Cache-Control': 'no-store' } })
    : text(404, 'not found');
  log({ scheme: 'app', url: request.url, method: request.method, status: res.status });
  return res;
}
const requestLog = [];
function log(entry) {
  requestLog.push(entry);
}
const text = (status, body) =>
  new Response(body, { status, headers: { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' } });

async function handle(request) {
  const url = new URL(request.url);
  const range = request.headers.get('range');
  const entry = { scheme: 'app-media', url: request.url, method: request.method, range };
  const done = (res, extra = {}) => {
    Object.assign(entry, { status: res.status, contentRange: res.headers.get('content-range'), contentLength: res.headers.get('content-length'), ...extra });
    log(entry);
    return res;
  };
  const parts = url.pathname.split('/').filter(Boolean); // host 'p' + [projectId, assetId]
  if (url.hostname !== 'p' || parts.length !== 2) return done(text(404, 'not found'));
  const found = lookupAsset(PROJECTS, parts[0], parts[1]);
  if (!found) return done(text(404, 'not found'));
  const { project, asset } = found;
  const r = resolveContained(project.root, asset.rel);
  if (!r.ok) return done(r.reason === 'outside' ? text(403, 'forbidden') : text(404, 'not found'));

  // One fd: stat and stream the same open file (no check/open race); reject non-regular files.
  const fh = await fs.promises.open(r.path, 'r');
  const st = await fh.stat();
  if (!st.isFile()) {
    await fh.close();
    return done(text(404, 'not found'));
  }
  const size = st.size;
  const p = parseRange(range, size);
  const base = {
    'Content-Type': asset.mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, max-age=31536000, immutable',
  };
  if (p.status === 416) {
    await fh.close();
    return done(new Response(null, { status: 416, headers: { ...base, 'Content-Range': `bytes */${size}` } }));
  }
  const length = p.end - p.start + 1;
  const headers = { ...base, 'Content-Length': String(length) };
  if (p.status === 206) headers['Content-Range'] = `bytes ${p.start}-${p.end}/${size}`;
  let body = null;
  if (request.method === 'HEAD') await fh.close();
  else body = Readable.toWeb(fs.createReadStream(null, { fd: fh, start: p.start, end: p.end })); // closes fh at end/destroy
  return done(new Response(body, { status: p.status, headers }), { bytes: length, start: p.start, end: p.end, size });
}

function summarize(log) {
  const byStatus = {};
  for (const e of log) byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
  const video = log.filter((e) => e.scheme === 'app-media' && e.url.endsWith('/video'));
  const ranged = video.filter((e) => e.range);
  const noRange = video.filter((e) => !e.range); // flagged: a <video> request without Range / answered 200
  const deliberate416 = ranged.filter((e) => e.status === 416); // from the deliberate unsatisfiable checks
  const badRange = ranged.filter((e) => e.status !== 416 && (e.status !== 206 || e.contentRange !== `bytes ${e.start}-${e.end}/${e.size}`));
  return {
    total: log.length, byStatus, rangedVideoRequests: ranged.length,
    ranged206WithCorrectContentRange: ranged.length - deliberate416.length - badRange.length,
    deliberate416: deliberate416.length, rangedNot206OrBadContentRange: badRange.length, badRange: badRange.slice(0, 5),
    videoRequestsWithoutRange: noRange.length, videoRequestsWithoutRangeDetail: noRange.slice(0, 5).map((e) => ({ method: e.method, status: e.status })),
    status200VideoRequests: video.filter((e) => e.status === 200).length,
  };
}

// Handler-case matrix via net.fetch (readable headers regardless of CORS): 14 §6.
async function matrix() {
  const base = 'app-media://p/';
  const cases = [
    ['full GET (cancel body)', 'spike/video', {}, 200],
    ['bytes=0-', 'spike/video', { Range: 'bytes=0-' }, 206],
    ['mid-range', 'spike/video', { Range: 'bytes=1000-1999' }, 206],
    ['suffix bytes=-500', 'spike/video', { Range: 'bytes=-500' }, 206],
    ['416 start past EOF', 'spike/video', { Range: 'bytes=99999999999-' }, 416],
    ['404 unknown asset', 'spike/nope', {}, 404],
    ['404 unknown project', 'nosuch/video', {}, 404],
    ['404 file missing', 'spike/ghost', {}, 404],
    ['404 directory (not a regular file)', 'spike/dir', {}, 404],
    ['404 prototype key as project (constructor)', 'constructor/video', {}, 404],
    ['404 prototype key as project (__proto__)', '__proto__/video', {}, 404],
    ['404 prototype key as asset (constructor)', 'spike/constructor', {}, 404],
    ['404 prototype key as asset (toString)', 'spike/toString', {}, 404],
    ['404 prototype key as asset (__proto__)', 'spike/__proto__', {}, 404],
    ['403 symlink escape', 'spike/link', {}, 403],
    ['403 ../ traversal', 'spike/traversal', {}, 403],
  ];
  const results = [];
  for (const [name, id, headers, want] of cases) {
    const r = await net.fetch(base + id, { headers });
    const body = r.status >= 400 ? await r.text() : (await r.body?.cancel(), null);
    results.push({
      name, want, status: r.status, ok: r.status === want,
      contentRange: r.headers.get('content-range'), contentLength: r.headers.get('content-length'),
      acceptRanges: r.headers.get('accept-ranges'), cacheControl: r.headers.get('cache-control'),
      leaksPath: body ? body.includes(work) || body.includes('/Users') : false,
    });
  }
  return results;
}

app.whenReady().then(async () => {
  setupFixtures();
  protocol.handle('app-media', handle);
  protocol.handle('app', handleApp);
  const win = new BrowserWindow({
    width: 800, height: 600, show: !bench,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(here, 'preload.cjs') },
  });
  const rendererConsole = [];
  win.webContents.on('console-message', (e) => rendererConsole.push({ level: e.level, message: e.message, source: e.sourceId }));

  const finish = async (rendererResult) => {
    const preMatrixLog = [...requestLog]; // renderer-driven traffic only
    const mx = await matrix();
    const mem = process.memoryUsage();
    const metrics = app.getAppMetrics().map((m) => ({ type: m.type, workingSetKB: m.memory.workingSetSize, peakWorkingSetKB: m.memory.peakWorkingSetSize }));
    const log = [...requestLog];
    const result = {
      electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node,
      platform: `${process.platform}-${process.arch}`,
      renderer: rendererResult, handlerMatrix: mx, requestSummary: summarize(preMatrixLog),
      mainMemoryMB: { rss: +(mem.rss / 1048576).toFixed(1), heapUsed: +(mem.heapUsed / 1048576).toFixed(1) },
      processMetrics: metrics, rendererConsole: rendererConsole.slice(0, 40),
      requestLogSample: log.filter((e) => e.scheme === 'app-media' && e.url.endsWith('/video')).slice(0, 12),
    };
    // keep every run: bench-result-<n>.json (n = next free index)
    let n = 1;
    while (fs.existsSync(path.join(work, `bench-result-${n}.json`))) n++;
    result.resultFile = path.join(work, `bench-result-${n}.json`);
    fs.writeFileSync(result.resultFile, JSON.stringify({ ...result, requestLog: log }, null, 1));
    console.log(JSON.stringify(result, null, 1));
    const seekOk = rendererResult?.seekStats?.p95 <= 500;
    const allOk = !rendererResult?.error && seekOk && mx.every((m) => m.ok) && result.requestSummary.rangedNot206OrBadContentRange === 0;
    app.exit(allOk ? 0 : 1);
  };

  if (bench) {
    ipcMain.once('bench-result', (_e, r) => finish(r));
    setTimeout(() => finish({ error: 'timeout 120 s' }), 120000);
  }
  win.loadURL('app://spike/index.html');
});
