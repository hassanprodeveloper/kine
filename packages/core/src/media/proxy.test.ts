import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { hook as interruptStale } from '../project/hooks/interrupt-stale-nodes';
import type { FfmpegRunner, MediaProbe } from './ffmpeg';
import { proxyArgs, proxyEncoderFor, proxyScale, selectProxyEncoder, selectProxyPlan, vp9ProxyArgs, canMakeProxy, hasHardwareEncoder, makeProxy } from './proxy';
import { posterArgs, posterSeekSec } from './poster';

const probe = (over: Partial<MediaProbe> = {}): MediaProbe => ({
  width: 1920, height: 1080, fps: 24, durationMs: 60000, vcodec: 'prores', hasAudio: true, container: 'mov,mp4,m4a,3gp,3g2,mj2', ...over,
});

describe('proxyScale (Q-1-16 / 10 §5)', () => {
  it('1080p source: long edge 1280 via the Q-1-16 filter', () => {
    expect(proxyScale(1920, 1080)).toBe('scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2');
  });
  it('<=720p source: long edge 960', () => {
    expect(proxyScale(1280, 720)).toBe('scale=w=960:h=960:force_original_aspect_ratio=decrease:force_divisible_by=2');
  });
  it('never upscales: source already within the cap keeps its size', () => {
    expect(proxyScale(640, 360)).toBeNull();
    expect(proxyScale(960, 540)).toBeNull();
  });
  it('odd dims inside the cap are rounded down to even', () => {
    expect(proxyScale(641, 361)).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  });
  it('portrait uses the long edge', () => {
    expect(proxyScale(1080, 1920)).toBe('scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2');
  });
});

describe('proxyArgs golden arrays', () => {
  it('h264_videotoolbox, 1080p24 with audio', () => {
    expect(proxyArgs(probe(), 'h264_videotoolbox', '/in.mov', '/out.tmp.mp4')).toEqual([
      '-y', '-i', '/in.mov',
      '-vf', 'scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-r', '24',
      '-c:v', 'h264_videotoolbox', '-b:v', '3M',
      '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
      '-movflags', '+faststart',
      '/out.tmp.mp4',
    ]);
  });
  it('h264_mf, small source without audio and no scaling', () => {
    expect(proxyArgs(probe({ width: 640, height: 360, hasAudio: false, fps: 30 }), 'h264_mf', '/i.mp4', '/o.tmp.mp4')).toEqual([
      '-y', '-i', '/i.mp4', '-r', '30', '-c:v', 'h264_mf', '-b:v', '3M', '-an', '-movflags', '+faststart', '/o.tmp.mp4',
    ]);
  });
  it('omits -r when the source fps is unknown', () => {
    expect(proxyArgs(probe({ fps: null }), 'h264_mf', '/i', '/o')).not.toContain('-r');
  });
});

describe('encoder choice', () => {
  it('maps platform to its hardware H.264 encoder', () => {
    expect(proxyEncoderFor('darwin')).toBe('h264_videotoolbox');
    expect(proxyEncoderFor('win32')).toBe('h264_mf');
    expect(proxyEncoderFor('linux')).toBeNull();
  });
  it('null when the build lacks the encoder (DL-31: no proxy, play the original)', () => {
    expect(selectProxyEncoder('darwin', new Set(['aac']))).toBeNull();
    expect(selectProxyEncoder('darwin', new Set(['h264_videotoolbox']))).toBe('h264_videotoolbox');
  });
});

describe('selectProxyPlan (DL-31, Q-1-68 branch A)', () => {
  it('prefers the hardware H.264 encoder', () => {
    expect(selectProxyPlan('win32', new Set(['h264_mf', 'libvpx-vp9', 'libopus']))).toEqual({ kind: 'hw', encoder: 'h264_mf' });
  });
  it('falls back to VP9 + libopus when no hardware encoder', () => {
    expect(selectProxyPlan('win32', new Set(['libvpx-vp9', 'libopus', 'opus']))).toEqual({ kind: 'vp9', audio: 'libopus' });
  });
  it('uses the native opus encoder when libopus is not listed', () => {
    expect(selectProxyPlan('darwin', new Set(['libvpx-vp9', 'opus']))).toEqual({ kind: 'vp9', audio: 'opus' });
  });
  it('VP9 without any opus encoder: null (no proxy)', () => {
    expect(selectProxyPlan('darwin', new Set(['libvpx-vp9', 'aac']))).toBeNull();
  });
  it('neither hardware nor libvpx-vp9: null, the original plays', () => {
    expect(selectProxyPlan('darwin', new Set(['aac', 'opus']))).toBeNull();
  });
  it('forced-missing hardware encoder (14 §6 flag)', () => {
    expect(selectProxyPlan('darwin', new Set(['h264_videotoolbox', 'libvpx-vp9', 'opus']), { noHardware: true })).toEqual({ kind: 'vp9', audio: 'opus' });
    expect(selectProxyPlan('darwin', new Set(['h264_videotoolbox']), { noHardware: true })).toBeNull();
  });
});

describe('canMakeProxy (module enqueue filter, Q-1-104)', () => {
  const fake = (...names: string[]) => ({ encoders: async () => new Set(names) });
  it('a VP9-only encoder list enqueues the proxy; hasHardwareEncoder is false', async () => {
    expect(await canMakeProxy(fake('libvpx-vp9', 'libopus'), 'win32')).toBe(true);
    expect(await hasHardwareEncoder(fake('libvpx-vp9', 'libopus'), 'win32')).toBe(false);
  });
  it('hardware-only enqueues; neither does not', async () => {
    expect(await canMakeProxy(fake('h264_mf'), 'win32')).toBe(true);
    expect(await canMakeProxy(fake('aac'), 'win32')).toBe(false);
  });
});

describe('vp9ProxyArgs golden arrays (Q-1-68 / S3.2)', () => {
  it('libopus, 1080p24 with audio', () => {
    expect(vp9ProxyArgs(probe(), 'libopus', '/in.mov', '/out.tmp.webm')).toEqual([
      '-y', '-i', '/in.mov',
      '-vf', 'scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-r', '24',
      '-c:v', 'libvpx-vp9', '-b:v', '3M', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1',
      '-c:a', 'libopus', '-b:a', '128k', '-ac', '2',
      '/out.tmp.webm',
    ]);
  });
  it('native opus needs -strict -2', () => {
    expect(vp9ProxyArgs(probe({ width: 640, height: 360, fps: 30 }), 'opus', '/i', '/o.tmp.webm')).toEqual([
      '-y', '-i', '/i', '-r', '30',
      '-c:v', 'libvpx-vp9', '-b:v', '3M', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1',
      '-c:a', 'opus', '-strict', '-2', '-b:a', '128k', '-ac', '2',
      '/o.tmp.webm',
    ]);
  });
  it('no audio stream: -an', () => {
    const a = vp9ProxyArgs(probe({ hasAudio: false }), 'libopus', '/i', '/o');
    expect(a).toContain('-an');
    expect(a).not.toContain('-c:a');
  });
});

describe('posterArgs (Q-1-16)', () => {
  it('seeks 1.0 s when the clip is longer, else 0', () => {
    expect(posterSeekSec(2000)).toBe(1);
    expect(posterSeekSec(1000)).toBe(0);
    expect(posterSeekSec(null)).toBe(0);
  });
  it('golden array', () => {
    expect(posterArgs('/in.mp4', '/o.tmp.jpg', 1)).toEqual([
      '-y', '-ss', '1', '-i', '/in.mp4', '-frames:v', '1',
      '-vf', 'scale=w=640:h=640:force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-q:v', '4', '-c:v', 'mjpeg', '/o.tmp.jpg',
    ]);
  });
});

describe('makeProxy: hardware encode fails -> drop failed row -> VP9 retry (fake runner, no libvpx needed)', () => {
  const migrations = resolve(__dirname, '../../../../migrations');
  const timers: Timers = { setTimeout: () => 0, clearTimeout: () => undefined };
  let dir: string;
  let appDb: AppDb;
  let svc: ProjectService;
  let open: OpenProject;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'kine-proxy-fallback-'));
    const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
    appDb = openAppDb(paths);
    svc = createProjectService({
      appDb, clock: { now: () => 1 }, timers, hub: new StreamHub({ timers }), migrationsFolder: join(migrations, 'project'),
      lockEnv: { appInstanceId: 'i', hostname: 'h', pid: process.pid, appVersion: 't' }, hooks: [interruptStale],
    });
    open = svc.open(svc.create({ name: 'Film', root: join(dir, 'projects') }).id);
    mkdirSync(join(open.root, 'assets'), { recursive: true });
    writeFileSync(join(open.root, 'assets/src.mov'), 'x');
    open.tx((tx) =>
      tx.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('src','video','take','assets/src.mov','ready','generated',1)").run(),
    );
  });
  afterEach(() => {
    svc.closeAll();
    appDb.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const fakeRunner = (encoders: string[], failHw: boolean): FfmpegRunner => {
    const calls: string[][] = [];
    return {
      encoders: async () => new Set(encoders),
      probe: async () => probe({ vcodec: 'prores' }),
      renderAtomic: async (a: { args: string[] }) => {
        calls.push(a.args);
        if (failHw && a.args.includes('h264_mf')) throw new Error('encoder exited 1');
        return probe({ vcodec: 'vp9', durationMs: 1000 });
      },
    } as unknown as FfmpegRunner;
  };
  const proxies = () => open.tx((tx) => tx.sqlite.prepare("SELECT rel_path, state FROM asset WHERE parent_asset_id = 'src' AND role = 'proxy'").all());

  it('drops the failed row, emits one deleted event, and ends made_fallback with a ready .webm row', async () => {
    const events: { entityId: string; state?: string }[] = [];
    open.events.on('asset.updated', (e) => events.push({ entityId: e.entityId, state: e.data.state }));
    const r = await makeProxy({ runner: fakeRunner(['h264_mf', 'libvpx-vp9', 'libopus'], true), project: open, clock: { now: () => 1 }, platform: 'win32' }, 'src');
    expect(r.status).toBe('made_fallback');
    expect(proxies()).toEqual([{ rel_path: 'proxies/src.webm', state: 'ready' }]);
    const hwId = events[0]!.entityId;
    expect(events.filter((e) => e.entityId === hwId).map((e) => e.state)).toEqual(['pending', 'deleted']);
    expect(events.filter((e) => e.state === 'deleted')).toHaveLength(1);
  });

  it('without libvpx-vp9 the failed hardware row stays and the result is skipped', async () => {
    const r = await makeProxy({ runner: fakeRunner(['h264_mf'], true), project: open, clock: { now: () => 1 }, platform: 'win32' }, 'src');
    expect(r.status).toBe('skipped');
    expect(proxies()).toEqual([{ rel_path: 'proxies/src.mp4', state: 'failed' }]);
  });
});
