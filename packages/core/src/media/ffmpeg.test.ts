import { constants as osConstants } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ProcessRunner, SpawnOptions, SpawnResult } from '../host/ports';
import { FfmpegRunner, downloadProbe, ProgressParser, SPAWN_FLAGS, ffmpegBinaries, parseProbe, probeArgs, wrapLowPriority } from './ffmpeg';

class FakeRunner implements ProcessRunner {
  calls: { file: string; args: string[]; opts: SpawnOptions }[] = [];
  constructor(private readonly reply: (file: string, args: string[], opts: SpawnOptions) => Partial<SpawnResult> | Promise<Partial<SpawnResult>>) {}
  async spawn(file: string, args: string[], opts: SpawnOptions): Promise<SpawnResult> {
    this.calls.push({ file, args, opts });
    const r = await this.reply(file, args, opts);
    return { code: 0, signal: null, stdout: '', stderr: '', ...r };
  }
}

describe('ffmpegBinaries', () => {
  it('lays out resources/ffmpeg/<platform-arch>/bin per P10-m', () => {
    expect(ffmpegBinaries('/res', 'darwin', 'x64')).toEqual({ ffmpeg: join('/res', 'ffmpeg', 'darwin-x64', 'bin', 'ffmpeg'), ffprobe: join('/res', 'ffmpeg', 'darwin-x64', 'bin', 'ffprobe') });
    expect(ffmpegBinaries('C:/res', 'win32', 'x64').ffmpeg).toBe(join('C:/res', 'ffmpeg', 'win32-x64', 'bin', 'ffmpeg.exe'));
  });
});

describe('ProgressParser', () => {
  it('emits one update per progress= block, across chunk boundaries', () => {
    const p = new ProgressParser();
    expect(p.push('frame=10\nout_time_ms=500000\nspe')).toEqual([]);
    const out = p.push('ed=2.5x\nprogress=continue\nframe=20\nout_time_ms=1000000\nspeed=N/A\nprogress=end\n');
    expect(out).toEqual([
      { outTimeMs: 500, speed: 2.5, done: false },
      { outTimeMs: 1000, speed: null, done: true },
    ]);
  });
});

describe('parseProbe', () => {
  it('reads dims, fps, duration, codecs and container', () => {
    const p = parseProbe({
      streams: [
        { codec_type: 'video', codec_name: 'h264', width: 640, height: 360, avg_frame_rate: '24/1' },
        { codec_type: 'audio', codec_name: 'aac', sample_rate: '48000' },
      ],
      format: { format_name: 'mov,mp4,m4a,3gp,3g2,mj2', duration: '2.000000', size: '1234', bit_rate: '4000' },
    });
    expect(p).toMatchObject({ width: 640, height: 360, fps: 24, durationMs: 2000, vcodec: 'h264', acodec: 'aac', hasAudio: true, container: 'mov,mp4,m4a,3gp,3g2,mj2', sizeBytes: 1234 });
  });
  it('rejects a file without a video stream', () => {
    expect(() => parseProbe({ streams: [{ codec_type: 'audio' }], format: {} })).toThrow(/video/);
  });
  it('fps 0/0 becomes null', () => {
    expect(parseProbe({ streams: [{ codec_type: 'video', codec_name: 'png', width: 1, height: 1, avg_frame_rate: '0/0' }], format: {} }).fps).toBeNull();
  });
});

describe('args and priority', () => {
  it('probeArgs follow Q-1-16', () => {
    expect(probeArgs('/a.mov')).toEqual(['-v', 'error', '-of', 'json', '-show_format', '-show_streams', '/a.mov']);
  });
  it('SPAWN_FLAGS are the 10 §5 set', () => {
    expect([...SPAWN_FLAGS]).toEqual(['-nostdin', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1']);
  });
  it('mac lowers priority with nice; other platforms spawn directly', () => {
    expect(wrapLowPriority('darwin', '/f', ['-i'])).toEqual({ file: 'nice', args: ['-n', '10', '/f', '-i'] });
    expect(wrapLowPriority('win32', '/f', ['-i'])).toEqual({ file: '/f', args: ['-i'] });
  });
});

describe('FfmpegRunner', () => {
  const mk = (r: FakeRunner, platform: NodeJS.Platform = 'win32') => new FfmpegRunner({ process: r, ffmpegPath: '/ff', ffprobePath: '/fp', platform });

  it('prepends the spawn flags and forwards progress and the abort signal', async () => {
    const r = new FakeRunner((_f, _a, o) => {
      o.onStdout?.('out_time_ms=2000000\nspeed=1.5x\nprogress=end\n');
      return {};
    });
    const seen: unknown[] = [];
    const ac = new AbortController();
    await mk(r).run(['-i', 'a', 'b'], { onProgress: (p) => seen.push(p), signal: ac.signal });
    expect(r.calls[0]!.file).toBe('/ff');
    expect(r.calls[0]!.args).toEqual([...SPAWN_FLAGS, '-i', 'a', 'b']);
    expect(r.calls[0]!.opts.signal).toBe(ac.signal);
    expect(seen).toEqual([{ outTimeMs: 2000, speed: 1.5, done: true }]);
  });

  it('wraps in nice on darwin', async () => {
    const r = new FakeRunner(() => ({}));
    await mk(r, 'darwin').run(['x']);
    expect(r.calls[0]!.file).toBe('nice');
    expect(r.calls[0]!.args.slice(0, 3)).toEqual(['-n', '10', '/ff']);
  });

  it('turns a non-zero exit into an internal KineError with the stderr tail', async () => {
    const r = new FakeRunner(() => ({ code: 1, stderr: 'boom' }));
    await expect(mk(r).run(['x'])).rejects.toMatchObject({ kine: { code: 'internal' }, message: expect.stringContaining('boom') });
  });

  it('probe parses ffprobe json', async () => {
    const r = new FakeRunner(() => ({ stdout: JSON.stringify({ streams: [{ codec_type: 'video', codec_name: 'h264', width: 2, height: 2, avg_frame_rate: '25/1' }], format: { duration: '1' } }) }));
    const p = await mk(r).probe('/a.mp4');
    expect(p.fps).toBe(25);
    expect(r.calls[0]!.file).toBe('/fp');
  });

  it('encoders lists names from -encoders', async () => {
    const r = new FakeRunner(() => ({ stdout: ' V....D h264_videotoolbox    VideoToolbox H.264 Encoder\n A....D aac   AAC\n' }));
    expect([...(await mk(r).encoders())].sort()).toEqual(['aac', 'h264_videotoolbox']);
  });
});

describe('Windows priority (Q-1-97)', () => {
  it('win32: onSpawn lowers the child to BELOW_NORMAL; other platforms pass no hook', async () => {
    const calls: [number, number][] = [];
    const hooks: boolean[] = [];
    const r = new FakeRunner((_f, _a, o) => {
      hooks.push(o.onSpawn !== undefined);
      o.onSpawn?.(4242);
      return {};
    });
    await new FfmpegRunner({ process: r, ffmpegPath: '/ff', ffprobePath: '/fp', platform: 'win32', setPriority: (pid, pr) => void calls.push([pid, pr]) }).run(['x']);
    expect(calls).toEqual([[4242, osConstants.priority.PRIORITY_BELOW_NORMAL]]);
    await new FfmpegRunner({ process: r, ffmpegPath: '/ff', ffprobePath: '/fp', platform: 'linux' }).run(['x']);
    expect(hooks).toEqual([true, false]);
  });
});

describe('downloadProbe (Downloader.setProbe adapter)', () => {
  it('maps the ffprobe result to the downloader ProbeInfo', async () => {
    const probe = downloadProbe({ probe: async () => ({ width: 640, height: 360, fps: 24, durationMs: 2000, vcodec: 'h264', hasAudio: true, container: 'mov,mp4' }) });
    expect(await probe('/x.mp4.part')).toEqual({ codec: 'h264', container: 'mov,mp4', width: 640, height: 360, durationMs: 2000, fps: 24 });
  });
  it('propagates an ffprobe rejection (the downloader treats it as a failed check)', async () => {
    const probe = downloadProbe({ probe: async () => { throw new Error('bad'); } });
    await expect(probe('/x')).rejects.toThrow('bad');
  });
});
