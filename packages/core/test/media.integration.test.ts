// Integration with a real ffmpeg (14 §6). Set KINE_FFMPEG_DIR to a bundle dir holding bin/ffmpeg and
// bin/ffprobe (e.g. .spike-out/ffmpeg/darwin-x64); without it the whole suite is skipped, visibly.
import { spawnSync } from 'node:child_process';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import appDbModule from '../src/app/app-db.module';
import { createEngine, type Engine } from '../src/engine';
import type { HostPorts, Transport } from '../src/host/ports';
import { NodeProcessRunner } from '../src/host/node-process';
import { defineModule } from '../src/modules';
import { FfmpegRunner, ffmpegBinaries } from '../src/media/ffmpeg';
import mediaModule, { findMissingWork, type MediaService } from '../src/media/media.module';
import { makePoster } from '../src/media/poster';
import { makeProxy, probeAndFillAsset, proxyEncoderFor } from '../src/media/proxy';
import downloaderModule from '../src/storage/downloader.module';
import projectModule from '../src/project/project.module';
import type { OpenProject, ProjectService } from '../src/project/service';

const ffDir = process.env['KINE_FFMPEG_DIR'];
const exe = process.platform === 'win32' ? '.exe' : '';
if (!ffDir) console.warn('media.integration: SKIPPED, KINE_FFMPEG_DIR is not set (no real ffmpeg available)');
const suite = ffDir ? describe : describe.skip;

const migrations = resolve(__dirname, '../../../migrations');

function atoms(file: string): string[] {
  const fd = openSync(file, 'r');
  const size = statSync(file).size;
  const out: string[] = [];
  try {
    const h = Buffer.alloc(16);
    for (let pos = 0; pos + 8 <= size; ) {
      readSync(fd, h, 0, 16, pos);
      let len = h.readUInt32BE(0);
      out.push(h.toString('latin1', 4, 8));
      if (len === 1) len = Number(h.readBigUInt64BE(8));
      else if (len === 0) len = size - pos;
      if (len < 8) break;
      pos += len;
    }
  } finally {
    closeSync(fd);
  }
  return out;
}

suite(`media integration (real ffmpeg: ${ffDir ?? 'unset'})`, () => {
  let dir: string;
  let engine: Engine;
  let project: OpenProject;
  let projects: ProjectService;
  let media: MediaService;
  let runner: FfmpegRunner;
  const ffmpeg = join(ffDir ?? '', 'bin', `ffmpeg${exe}`);
  const sources: Record<string, string> = {};

  const makeSource = (name: string, video: string[], size = '640x360'): void => {
    const rel = `imports/${name}`;
    mkdirSync(join(project.root, 'imports'), { recursive: true });
    const r = spawnSync(
      ffmpeg,
      ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=24`, '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000', '-t', '2', ...video, '-c:a', name.endsWith('.mov') ? 'pcm_s16le' : 'aac', join(project.root, rel)],
      { encoding: 'utf8' },
    );
    expect(r.status, r.stderr).toBe(0);
    sources[name] = rel;
  };
  let n = 0;
  /** Each take asset gets its own copy (rel_path is unique). */
  const addTake = (srcRel: string): string => {
    const id = `01TAKEASSET${String(n++).padStart(15, '0')}`;
    const rel = `imports/${id}${srcRel.slice(srcRel.lastIndexOf('.'))}`;
    copyFileSync(join(project.root, srcRel), join(project.root, rel));
    project.tx((tx) => {
      tx.sqlite
        .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES (?, 'video', 'take', ?, 'ready', 'generated', 1)")
        .run(id, rel);
    });
    return id;
  };

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'kine-media-'));
    const resources = join(dir, 'res');
    mkdirSync(join(resources, 'ffmpeg'), { recursive: true });
    symlinkSync(ffDir!, join(resources, 'ffmpeg', `${process.platform}-${process.arch}`), 'dir');
    const transport: Transport = { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined };
    const host: HostPorts = {
      process: new NodeProcessRunner(),
      clock: { now: () => Date.now() },
      timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
      transport,
    };
    const probe = defineModule({ id: 'probe', dependsOn: ['project', 'media'], init: (c) => {
        projects = c.get('projects');
        media = c.get('media');
      },
    });
    engine = await createEngine({
      paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources, temp: dir, migrations },
      host,
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, projectModule, downloaderModule, mediaModule, probe],
    });
    const c = projects.create({ name: 'Media', root: join(dir, 'projects') });
    project = projects.open(c.id);
    await media.idle(); // the open-time boot scan is async: let it finish before takes are added
    const bins = ffmpegBinaries(resources, process.platform, process.arch);
    runner = new FfmpegRunner({ process: host.process, ffmpegPath: bins.ffmpeg, ffprobePath: bins.ffprobe });
    const hw = proxyEncoderFor(process.platform);
    if (!hw) throw new Error(`no hardware H.264 encoder on ${process.platform}`);
    makeSource('h264.mp4', ['-c:v', hw]);
    makeSource('prores-360.mov', ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le']);
    makeSource('prores-720.mov', ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le'], '1280x720');
    makeSource('prores-1080.mov', ['-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le'], '1920x1080');
  }, 120_000);

  afterAll(async () => {
    await engine?.stop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  const rowOf = (id: string) =>
    project.tx((tx) => tx.sqlite.prepare('SELECT * FROM asset WHERE id = ?').get(id) as Record<string, unknown>);
  const abs = (rel: string): string => join(project.root, rel);

  it('proxy of an H.264 take: h264 + aac, even dims <= 1280, moov before mdat, asset row + events', async () => {
    const src = addTake(sources['h264.mp4']!);
    const events: { state?: string; role?: string }[] = [];
    const off = project.events.on('asset.updated', (e) => events.push({ state: e.data.state, role: e.data.role }));
    const r = await makeProxy({ runner, project, clock: { now: () => 1 } }, src);
    off();
    expect(r.status).toBe('made');
    if (r.status !== 'made') return;
    const row = rowOf(r.assetId);
    expect(row).toMatchObject({ role: 'proxy', kind: 'video', origin: 'derived', parent_asset_id: src, state: 'ready', rel_path: `proxies/${src}.mp4` });
    const file = abs(row['rel_path'] as string);
    const p = await runner.probe(file);
    expect(p).toMatchObject({ vcodec: 'h264', acodec: 'aac' });
    expect(Math.max(p.width, p.height)).toBeLessThanOrEqual(1280);
    expect(p.width % 2 === 0 && p.height % 2 === 0).toBe(true);
    const a = atoms(file);
    expect(a.indexOf('moov')).toBeGreaterThan(-1);
    expect(a.indexOf('moov')).toBeLessThan(a.indexOf('mdat'));
    expect(existsSync(abs(`proxies/${src}.tmp.mp4`))).toBe(false);
    expect(events.map((e) => e.state)).toEqual(['pending', 'ready']);
  }, 60_000);

  it('proxy of a ProRes 422 HQ 1080p take is 1280x720 H.264', async () => {
    const src = addTake(sources['prores-1080.mov']!);
    const r = await makeProxy({ runner, project, clock: { now: () => 1 } }, src);
    expect(r.status).toBe('made');
    if (r.status !== 'made') return;
    const p = await runner.probe(abs(`proxies/${src}.mp4`));
    expect(p).toMatchObject({ vcodec: 'h264', width: 1280, height: 720 });
  }, 60_000);

  it('proxy of a 720p-class ProRes take (short edge <= 720) is capped at 960 long edge', async () => {
    const src = addTake(sources['prores-720.mov']!);
    const r = await makeProxy({ runner, project, clock: { now: () => 1 } }, src);
    expect(r.status).toBe('made');
    const p = await runner.probe(abs(`proxies/${src}.mp4`));
    expect(p).toMatchObject({ vcodec: 'h264', width: 960, height: 540 });
  }, 60_000);

  it('proxy of a ProRes 422 640x360 take keeps its size and stays H.264', async () => {
    const src = addTake(sources['prores-360.mov']!);
    const r = await makeProxy({ runner, project, clock: { now: () => 1 } }, src);
    expect(r.status).toBe('made');
    const p = await runner.probe(abs(`proxies/${src}.mp4`));
    expect(p).toMatchObject({ vcodec: 'h264', width: 640, height: 360 });
  }, 60_000);

  it('poster is a 640 px long-edge JPEG (1080p source scaled down)', async () => {
    const src = addTake(sources['prores-1080.mov']!);
    const r = await makePoster({ runner, project, clock: { now: () => 1 } }, src);
    expect(r.status).toBe('ready');
    const file = abs(`proxies/${src}.jpg`);
    const p = await runner.probe(file);
    expect(p).toMatchObject({ vcodec: 'mjpeg', width: 640, height: 360 });
    expect(rowOf((r as { assetId: string }).assetId)).toMatchObject({ role: 'poster', kind: 'image', parent_asset_id: src, state: 'ready' });
  }, 60_000);

  it('probeAndFillAsset writes codec, dims, duration and fps onto the original', async () => {
    const src = addTake(sources['prores-360.mov']!);
    await probeAndFillAsset({ runner, project, clock: { now: () => 1 } }, src);
    expect(rowOf(src)).toMatchObject({ codec: 'prores', width: 640, height: 360, fps: 24, mime: 'video/quicktime' });
    expect(Number(rowOf(src)['duration_ms'])).toBeGreaterThan(1800);
  }, 60_000);

  it('no hardware encoder and no libvpx-vp9 in the build: skipped_no_hw, no row (DL-31)', async () => {
    const src = addTake(sources['h264.mp4']!);
    const bare = Object.create(runner, { encoders: { value: async () => new Set<string>() } }) as FfmpegRunner;
    const r = await makeProxy({ runner: bare, project, clock: { now: () => 1 } }, src);
    expect(r).toEqual({ status: 'skipped_no_hw' });
    expect(project.tx((tx) => tx.sqlite.prepare('SELECT COUNT(*) AS n FROM asset WHERE parent_asset_id = ?').get(src))).toEqual({ n: 0 });
  });

  it('forced-missing hardware encoder (14 §6 flag): VP9 WebM when the build has libvpx-vp9, else no proxy', async () => {
    const src = addTake(sources['prores-360.mov']!);
    const enc = await runner.encoders();
    const r = await makeProxy({ runner, project, clock: { now: () => 1 } }, src, { noHardware: true });
    if (!enc.has('libvpx-vp9')) {
      expect(r).toEqual({ status: 'skipped_no_hw' });
      return;
    }
    expect(r.status).toBe('made_fallback');
    const p = await runner.probe(abs(`proxies/${src}.webm`));
    expect(p).toMatchObject({ vcodec: 'vp9', width: 640, height: 360, acodec: 'opus' });
    expect(rowOf((r as { assetId: string }).assetId)).toMatchObject({ role: 'proxy', state: 'ready', mime: 'video/webm', rel_path: `proxies/${src}.webm` });
    expect(existsSync(abs(`proxies/${src}.tmp.webm`))).toBe(false);
  }, 120_000);

  it('a failing hardware encode falls back to VP9 and leaves no failed row', async () => {
    const enc = await runner.encoders();
    const src = addTake(sources['prores-360.mov']!);
    const hw = proxyEncoderFor(process.platform)!;
    const flaky = Object.create(runner, {
      renderAtomic: { value: (a: { args: string[] }) => (a.args.includes(hw) ? Promise.reject(new Error('encoder exited 1')) : runner.renderAtomic(a as never)) },
    }) as FfmpegRunner;
    const r = await makeProxy({ runner: flaky, project, clock: { now: () => 1 } }, src);
    const rows = project.tx((tx) => tx.sqlite.prepare("SELECT rel_path, state FROM asset WHERE parent_asset_id = ? AND role = 'proxy'").all(src));
    if (!enc.has('libvpx-vp9')) {
      expect(r).toMatchObject({ status: 'skipped' }); // no VP9 in this build: the failed row stays, the original plays
      expect(rows).toEqual([{ rel_path: `proxies/${src}.mp4`, state: 'failed' }]);
      return;
    }
    expect(r.status).toBe('made_fallback');
    expect(rows).toEqual([{ rel_path: `proxies/${src}.webm`, state: 'ready' }]);
  }, 120_000);

  it('an undecodable original leaves a failed row and no tmp file', async () => {
    writeFileSync(abs('imports/broken.mp4'), 'not a video');
    const src = addTake('imports/broken.mp4');
    const r = await makePoster({ runner, project, clock: { now: () => 1 } }, src);
    expect(r.status).toBe('skipped');
    expect(project.tx((tx) => tx.sqlite.prepare("SELECT state FROM asset WHERE parent_asset_id = ? AND role = 'poster'").get(src))).toEqual({ state: 'failed' });
    expect(existsSync(abs(`proxies/${src}.tmp.jpg`))).toBe(false);
  });

  it('module: a take turning ready via asset.updated gets probe, poster and proxy', async () => {
    expect(media.status()).toEqual({ available: true });
    const id = `01MODTAKE${String(n++).padStart(17, '0')}`;
    const rel = `imports/${id}.mp4`;
    copyFileSync(join(project.root, sources['h264.mp4']!), join(project.root, rel));
    project.tx((tx) => {
      tx.sqlite
        .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES (?, 'video', 'take', ?, 'ready', 'generated', 1)")
        .run(id, rel);
      project.events.emit([{ type: 'asset.updated', entityId: id, data: { role: 'take', state: 'ready' } }]);
    });
    await media.idle();
    const kids = project.tx((tx) => tx.sqlite.prepare('SELECT role, state FROM asset WHERE parent_asset_id = ? ORDER BY role').all(id));
    expect(kids).toEqual([{ role: 'poster', state: 'ready' }, { role: 'proxy', state: 'ready' }]);
    expect(rowOf(id)).toMatchObject({ codec: 'h264', width: 640, height: 360 });
  }, 90_000);

  it('cancelling a running job removes its pending row and emits state deleted', async () => {
    const src = addTake(sources['prores-1080.mov']!);
    const ac = new AbortController();
    ac.abort();
    const states: (string | undefined)[] = [];
    const off = project.events.on('asset.updated', (e) => states.push(e.data.state));
    await expect(makePoster({ runner, project, clock: { now: () => 1 } }, src, { signal: ac.signal })).rejects.toBeDefined();
    off();
    expect(states).toEqual(['pending', 'deleted']);
    expect(project.tx((tx) => tx.sqlite.prepare('SELECT COUNT(*) AS n FROM asset WHERE parent_asset_id = ?').get(src))).toEqual({ n: 0 });
  });

  it('boot scan: failed derived rows are not retried, proxy is skipped without an encoder (Q-1-97)', () => {
    const src = addTake(sources['h264.mp4']!);
    project.tx((tx) => {
      tx.sqlite.prepare('UPDATE asset SET width = 640 WHERE id = ?').run(src);
      tx.sqlite
        .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, parent_asset_id, created_at) VALUES (?, 'image', 'poster', ?, 'failed', 'derived', ?, 1)")
        .run(`${src}P`, `proxies/${src}.jpg`, src);
    });
    const mine = (enc: boolean) => findMissingWork(project, enc).filter((m) => m.id === src);
    expect(mine(true)).toEqual([{ id: src, probe: false, poster: false, proxy: true }]);
    expect(mine(false)).toEqual([]);
  });
});
