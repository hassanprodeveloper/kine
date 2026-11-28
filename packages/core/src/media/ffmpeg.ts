// ffmpeg/ffprobe runner (10 §5 spawn rules): arg arrays through the ProcessRunner port (shell:false),
// `-nostdin -hide_banner -loglevel error -progress pipe:1`, lower OS priority on mac, outputs written
// as `<target>.tmp.<ext>` -> ffprobe check -> rename (10 §4).
import { renameSync, rmSync } from 'node:fs';
import { constants as osConstants, setPriority as osSetPriority } from 'node:os';
import { join } from 'node:path';
import { kineError } from '../errors';
import type { ProcessRunner } from '../host/ports';
import type { ProbeInfo } from '../storage/download';

export const SPAWN_FLAGS = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1'] as const;

/** `resources/ffmpeg/<platform-arch>/bin/{ffmpeg,ffprobe}[.exe]` (P10-m). */
export function ffmpegBinaries(resources: string, platform: NodeJS.Platform, arch: string): { ffmpeg: string; ffprobe: string } {
  const ext = platform === 'win32' ? '.exe' : '';
  const dir = join(resources, 'ffmpeg', `${platform}-${arch}`, 'bin');
  return { ffmpeg: join(dir, `ffmpeg${ext}`), ffprobe: join(dir, `ffprobe${ext}`) };
}

export interface Progress {
  /** Encoded output time so far, ms (`out_time_ms` is in microseconds despite its name). */
  outTimeMs: number | null;
  speed: number | null;
  done: boolean;
}

/** Incremental parser for `-progress pipe:1` key=value blocks (each ends with `progress=continue|end`). */
export class ProgressParser {
  private buf = '';
  private block: Record<string, string> = {};

  push(chunk: string): Progress[] {
    this.buf += chunk;
    const out: Progress[] = [];
    let nl: number;
    while ((nl = this.buf.indexOf('\n')) !== -1) {
      const line = this.buf.slice(0, nl).trim();
      this.buf = this.buf.slice(nl + 1);
      const eq = line.indexOf('=');
      if (eq <= 0) continue;
      const k = line.slice(0, eq);
      const v = line.slice(eq + 1);
      if (k !== 'progress') {
        this.block[k] = v;
        continue;
      }
      const us = Number(this.block['out_time_ms']);
      const speed = Number.parseFloat(this.block['speed'] ?? '');
      out.push({
        outTimeMs: Number.isFinite(us) && this.block['out_time_ms'] !== undefined ? Math.round(us / 1000) : null,
        speed: Number.isFinite(speed) ? speed : null,
        done: v === 'end',
      });
      this.block = {};
    }
    return out;
  }
}

export interface MediaProbe {
  width: number;
  height: number;
  /** Average frame rate; null when ffprobe reports 0/0. */
  fps: number | null;
  durationMs: number | null;
  vcodec: string;
  acodec?: string;
  hasAudio: boolean;
  container: string;
  sizeBytes?: number;
  bitRate?: number;
}

interface RawStream {
  codec_type?: string;
  codec_name?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
}
interface RawProbe {
  streams?: RawStream[];
  format?: { format_name?: string; duration?: string; size?: string; bit_rate?: string };
}

const fpsOf = (s: string | undefined): number | null => {
  const m = /^(\d+)\/(\d+)$/.exec(s ?? '');
  if (!m || Number(m[2]) === 0 || Number(m[1]) === 0) return null;
  return Number(m[1]) / Number(m[2]);
};

export function parseProbe(json: unknown): MediaProbe {
  const j = json as RawProbe;
  const v = j.streams?.find((s) => s.codec_type === 'video');
  if (!v || typeof v.width !== 'number' || typeof v.height !== 'number') throw kineError('invalid_request', 'ffprobe found no video stream');
  const a = j.streams?.find((s) => s.codec_type === 'audio');
  const f = j.format ?? {};
  const dur = Number(f.duration);
  const size = Number(f.size);
  const br = Number(f.bit_rate);
  return {
    width: v.width,
    height: v.height,
    fps: fpsOf(v.avg_frame_rate),
    durationMs: f.duration !== undefined && Number.isFinite(dur) ? Math.round(dur * 1000) : null,
    vcodec: v.codec_name ?? 'unknown',
    ...(a ? { acodec: a.codec_name ?? 'unknown' } : {}),
    hasAudio: a !== undefined,
    container: f.format_name ?? 'unknown',
    ...(f.size !== undefined && Number.isFinite(size) ? { sizeBytes: size } : {}),
    ...(f.bit_rate !== undefined && Number.isFinite(br) ? { bitRate: br } : {}),
  };
}

/** Q-1-16: `-of json` with `-show_format -show_streams`. */
export const probeArgs = (file: string): string[] => ['-v', 'error', '-of', 'json', '-show_format', '-show_streams', file];

/** 07 §10: `nice` on mac; Windows lowers the priority after spawn through `onSpawn` (Q-1-97). */
export function wrapLowPriority(platform: NodeJS.Platform, file: string, args: string[]): { file: string; args: string[] } {
  return platform === 'darwin' ? { file: 'nice', args: ['-n', '10', file, ...args] } : { file, args };
}

export interface RunOptions {
  onProgress?(p: Progress): void;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface FfmpegRunnerOptions {
  process: ProcessRunner;
  ffmpegPath: string;
  ffprobePath: string;
  platform?: NodeJS.Platform;
  /** Test seam; defaults to `os.setPriority`. */
  setPriority?(pid: number, priority: number): void;
}

export class FfmpegRunner {
  private readonly platform: NodeJS.Platform;
  private encoderSet: Promise<Set<string>> | undefined;

  constructor(private readonly o: FfmpegRunnerOptions) {
    this.platform = o.platform ?? process.platform;
  }

  /** Runs ffmpeg with the fixed spawn flags prepended; a non-zero exit rejects with the stderr tail. */
  async run(args: string[], opts: RunOptions = {}): Promise<void> {
    const parser = new ProgressParser();
    const { file, args: argv } = wrapLowPriority(this.platform, this.o.ffmpegPath, [...SPAWN_FLAGS, ...args]);
    const r = await this.o.process.spawn(file, argv, {
      ...(opts.signal ? { signal: opts.signal } : {}),
      ...(opts.timeoutMs !== undefined ? { timeoutMs: opts.timeoutMs } : {}),
      ...(this.platform === 'win32'
        ? { onSpawn: (pid: number) => (this.o.setPriority ?? osSetPriority)(pid, osConstants.priority.PRIORITY_BELOW_NORMAL) }
        : {}),
      onStdout: (c) => {
        if (opts.onProgress) for (const p of parser.push(c)) opts.onProgress(p);
      },
    });
    if (r.code !== 0) {
      const why = opts.signal?.aborted ? 'cancelled' : `exit ${r.code ?? r.signal}`;
      throw kineError('internal', `ffmpeg failed (${why}): ${r.stderr.trim().slice(-500)}`);
    }
  }

  async probe(file: string, opts: { signal?: AbortSignal } = {}): Promise<MediaProbe> {
    const r = await this.o.process.spawn(this.o.ffprobePath, probeArgs(file), { ...(opts.signal ? { signal: opts.signal } : {}), timeoutMs: 30_000 });
    if (r.code !== 0) throw kineError('invalid_request', `ffprobe rejected the file: ${r.stderr.trim().slice(-300)}`);
    let json: unknown;
    try {
      json = JSON.parse(r.stdout);
    } catch {
      throw kineError('internal', 'ffprobe returned invalid JSON');
    }
    return parseProbe(json);
  }

  /** Encoder names of this build (`ffmpeg -encoders`), cached for the runner's lifetime. */
  encoders(): Promise<Set<string>> {
    this.encoderSet ??= this.o.process.spawn(this.o.ffmpegPath, ['-hide_banner', '-encoders'], { timeoutMs: 30_000 }).then((r) => {
      const names = new Set<string>();
      for (const line of r.stdout.split('\n')) {
        const m = /^\s*[VAS][A-Z.]{5}\s+(\S+)/.exec(line);
        if (m) names.add(m[1]!);
      }
      return names;
    });
    return this.encoderSet;
  }

  /**
   * 10 §4: ffmpeg writes `tmpAbs` (`<target>.tmp.<ext>`), ffprobe checks it, then it is renamed to
   * `finalAbs`. The tmp file is removed on any failure.
   */
  async renderAtomic(a: {
    tmpAbs: string;
    finalAbs: string;
    args: string[];
    check?(p: MediaProbe): void;
    onProgress?(p: Progress): void;
    signal?: AbortSignal;
  }): Promise<MediaProbe> {
    rmSync(a.tmpAbs, { force: true });
    try {
      await this.run(a.args, { ...(a.onProgress ? { onProgress: a.onProgress } : {}), ...(a.signal ? { signal: a.signal } : {}) });
      const p = await this.probe(a.tmpAbs, a.signal ? { signal: a.signal } : {});
      a.check?.(p);
      renameSync(a.tmpAbs, a.finalAbs);
      return p;
    } catch (e) {
      rmSync(a.tmpAbs, { force: true });
      throw e;
    }
  }
}

export const tmpNameFor = (finalAbs: string): string => {
  const dot = finalAbs.lastIndexOf('.');
  return `${finalAbs.slice(0, dot)}.tmp${finalAbs.slice(dot)}`;
};

/** Adapter for `Downloader.setProbe()` (07 §9, Q-1-97 (5)): ffprobe check of the `.part` file. */
export const downloadProbe =
  (runner: Pick<FfmpegRunner, 'probe'>) =>
  async (file: string): Promise<ProbeInfo> => {
    const p = await runner.probe(file);
    return {
      codec: p.vcodec,
      container: p.container,
      width: p.width,
      height: p.height,
      ...(p.durationMs !== null ? { durationMs: p.durationMs } : {}),
      ...(p.fps !== null ? { fps: p.fps } : {}),
    };
  };
