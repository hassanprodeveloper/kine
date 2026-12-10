// Render-path sink (E4-T03b, A-E4-4/A-E4-5, DL-134 (7)): receives PCM audio and RGBA frames from the renderer,
// writes them to ffmpeg, and reports progress and the end to the engine. Paths and args come only from the engine
// and are never returned or echoed. Memory: only the frames of calls still awaiting their write are held.
import {
  ExportRenderAbortSchema,
  ExportRenderFinishSchema,
  ExportRenderOpenSchema,
  ExportRenderStartVideoSchema,
  ExportRenderTargetSchema,
  ExportRenderWriteAudioSchema,
  ExportRenderWriteFrameSchema,
  RENDER_CHANNELS,
  RENDER_SAMPLE_RATE,
  type RenderTarget,
} from '@kine/schema';

export type SinkErrorCode = 'cancelled' | 'invalid_request' | 'internal';

export class RenderSinkError extends Error {
  constructor(
    readonly code: SinkErrorCode,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = 'RenderSinkError';
  }
}

/** The part of a Node Writable the sink uses. */
export interface SinkWritable {
  write(chunk: Buffer): boolean;
  end(cb?: () => void): unknown;
  once(event: 'drain' | 'error' | 'finish', cb: (e?: unknown) => void): unknown;
  on(event: 'error', cb: (e: unknown) => void): unknown;
}
export interface SinkReadable {
  on(event: 'data', cb: (chunk: Buffer | string) => void): unknown;
}
/** The part of a Node ChildProcess the sink uses. */
export interface SinkChild {
  stdin: SinkWritable;
  stderr: SinkReadable;
  stdout?: SinkReadable | null;
  on(event: 'exit', cb: (code: number | null) => void): unknown;
  on(event: 'error', cb: (e: unknown) => void): unknown;
  kill(): unknown;
}

export interface ExportRenderSinkDeps {
  /** The host-rpc main -> engine call (`HostRpcServer.call`), loosened to names and plain params. */
  callEngine(method: string, params: unknown): Promise<unknown>;
  spawn(cmd: string, args: string[], opts: { shell: false; stdio: ['pipe', 'pipe', 'pipe'] }): SinkChild;
  fs: { createWriteStream(path: string): SinkWritable; rm(path: string): Promise<void> };
  now(): number;
}

type EngineTarget = {
  ffmpegPath: string;
  args: string[];
  audioAbs: string;
  width: number;
  height: number;
  fps: number;
  durationFrames: number;
};

interface Session {
  projectId: string;
  exportId: string;
  target: EngineTarget;
  state: 'audio' | 'video' | 'finishing' | 'done' | 'cancelled';
  audio: SinkWritable;
  child: SinkChild | null;
  exited: Promise<number> | null;
  frames: number;
  lastPct: number;
  stderrLast: string;
  frameBytes: number;
  waiters: Set<(e: RenderSinkError) => void>;
}

/** Normalizes what an IPC invoke delivers (ArrayBuffer, a typed array or a Buffer) to a Buffer without copying. */
export function toBuffer(v: unknown): Buffer {
  if (v instanceof ArrayBuffer) return Buffer.from(v);
  if (ArrayBuffer.isView(v)) return Buffer.from(v.buffer as ArrayBuffer, v.byteOffset, v.byteLength);
  throw new RenderSinkError('invalid_request', 'payload must be binary');
}

/** The last stderr line, with every path-like token masked and capped at 300 chars (12 §7). */
export function safeMessage(stderr: string): string {
  const last =
    stderr
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l !== '')
      .pop() ?? 'ffmpeg failed';
  return last.replace(/\S*[\\/]\S*/g, '<path>').slice(0, 300);
}

function parseIds<S extends { safeParse(v: unknown): { success: boolean; data?: unknown } }>(schema: S, v: unknown): Record<string, string> {
  const r = schema.safeParse(v);
  if (!r.success) throw new RenderSinkError('invalid_request', 'invalid payload');
  return r.data as Record<string, string>;
}

export function createExportRenderSink(deps: ExportRenderSinkDeps) {
  const sessions = new Map<string, Session>();
  const call = (m: string, p: unknown): Promise<unknown> => deps.callEngine(m, p);
  let held = 0;

  const get = (exportId: string): Session => {
    const s = sessions.get(exportId);
    if (s === undefined) throw new RenderSinkError('invalid_request', 'unknown export');
    if (s.state === 'cancelled') throw new RenderSinkError('cancelled', 'export cancelled');
    return s;
  };

  /** Binary payload: an object with exactly {exportId, <field>}; the id goes through the zod schema, the bytes are normalized. */
  const binary = (raw: unknown, field: 'pcm' | 'rgba', schema: { shape: { exportId: { safeParse(v: unknown): { success: boolean } } } }): { exportId: string; buf: Buffer } => {
    if (typeof raw !== 'object' || raw === null) throw new RenderSinkError('invalid_request', 'invalid payload');
    const o = raw as Record<string, unknown>;
    const keys = Object.keys(o).sort().join(',');
    if (keys !== [field, 'exportId'].sort().join(',') || !schema.shape.exportId.safeParse(o['exportId']).success) {
      throw new RenderSinkError('invalid_request', 'invalid payload');
    }
    return { exportId: o['exportId'] as string, buf: toBuffer(o[field]) };
  };

  /** write() then wait for drain when the stream is full; rejects when the session is cancelled meanwhile. */
  const writeTo = (s: Session, stream: SinkWritable, buf: Buffer): Promise<void> => {
    held += buf.byteLength;
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (e?: RenderSinkError): void => {
        if (settled) return;
        settled = true;
        s.waiters.delete(done);
        held -= buf.byteLength;
        if (e !== undefined) reject(e);
        else resolve();
      };
      s.waiters.add(done);
      try {
        if (stream.write(buf)) done();
        else stream.once('drain', () => done());
      } catch {
        done(new RenderSinkError('internal', 'write failed'));
      }
    });
  };

  const kill = (s: Session): void => {
    for (const w of [...s.waiters]) w(new RenderSinkError('cancelled', 'export cancelled'));
    try {
      s.child?.kill();
    } catch {
      /* already gone */
    }
    s.audio.end();
  };

  const cleanup = (s: Session): void => {
    void deps.fs.rm(s.target.audioAbs).catch(() => undefined);
  };

  const cancel = (s: Session, reportToEngine: boolean): void => {
    if (s.state === 'cancelled' || s.state === 'done') return;
    s.state = 'cancelled';
    kill(s);
    cleanup(s);
    if (reportToEngine) {
      void call('export.renderFinished', { projectId: s.projectId, exportId: s.exportId, ok: false, message: 'cancelled' }).catch(() => undefined);
    }
  };

  return {
    /** Bytes of writes still awaiting their stream (the memory the sink holds). */
    heldBytes: (): number => held,

    async open(raw: unknown): Promise<RenderTarget> {
      const { projectId, exportId } = parseIds(ExportRenderOpenSchema, raw);
      if (projectId === undefined || exportId === undefined) throw new RenderSinkError('invalid_request', 'invalid payload');
      if (sessions.has(exportId)) throw new RenderSinkError('invalid_request', 'export already open');
      const t = (await call('export.renderTarget', { projectId, exportId })) as EngineTarget;
      const view = ExportRenderTargetSchema.safeParse({
        width: t.width,
        height: t.height,
        fps: t.fps,
        durationFrames: t.durationFrames,
        sampleRate: RENDER_SAMPLE_RATE,
        channels: RENDER_CHANNELS,
      });
      if (!view.success) throw new RenderSinkError('internal', 'invalid render target');
      const audio = deps.fs.createWriteStream(t.audioAbs);
      const s: Session = {
        projectId,
        exportId,
        target: t,
        state: 'audio',
        audio,
        child: null,
        exited: null,
        frames: 0,
        lastPct: 0,
        stderrLast: '',
        frameBytes: t.width * t.height * 4,
        waiters: new Set(),
      };
      audio.on('error', () => cancel(s, true));
      sessions.set(exportId, s);
      return view.data;
    },

    async writeAudio(raw: unknown): Promise<void> {
      const { exportId, buf } = binary(raw, 'pcm', ExportRenderWriteAudioSchema);
      const s = get(exportId);
      if (s.state !== 'audio') throw new RenderSinkError('invalid_request', 'audio is closed');
      await writeTo(s, s.audio, buf);
    },

    async startVideo(raw: unknown): Promise<void> {
      const { exportId } = parseIds(ExportRenderStartVideoSchema, raw);
      const s = get(exportId as string);
      if (s.state !== 'audio') throw new RenderSinkError('invalid_request', 'video already started');
      await new Promise<void>((resolve) => s.audio.end(resolve));
      if ((s.state as Session['state']) === 'cancelled') throw new RenderSinkError('cancelled', 'export cancelled');
      const child = deps.spawn(s.target.ffmpegPath, s.target.args, { shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
      s.child = child;
      s.state = 'video';
      let err = '';
      child.stderr.on('data', (c) => {
        err = (err + c.toString()).slice(-4000);
        s.stderrLast = err;
      });
      child.stdout?.on('data', () => undefined);
      child.stdin.on('error', () => undefined); // EPIPE after an early exit: the exit code reports it
      s.exited = new Promise<number>((resolve) => {
        child.on('exit', (code) => {
          for (const w of [...s.waiters]) w(new RenderSinkError('internal', 'encoder stopped'));
          resolve(code ?? -1);
        });
        child.on('error', () => {
          s.stderrLast = 'ffmpeg could not start';
          resolve(-1);
        });
      });
    },

    async writeFrame(raw: unknown): Promise<void> {
      const { exportId, buf } = binary(raw, 'rgba', ExportRenderWriteFrameSchema);
      const s = get(exportId);
      if (s.state !== 'video' || s.child === null) throw new RenderSinkError('invalid_request', 'video not started');
      if (buf.byteLength !== s.frameBytes) throw new RenderSinkError('invalid_request', 'frame size mismatch');
      await writeTo(s, s.child.stdin, buf);
      s.frames += 1;
      const pct = Math.min(99, Math.floor((s.frames * 100) / s.target.durationFrames));
      if (pct > s.lastPct) {
        s.lastPct = pct;
        void call('export.renderProgress', { projectId: s.projectId, exportId, pct }).catch(() => undefined);
      }
    },

    async finish(raw: unknown): Promise<void> {
      const { exportId } = parseIds(ExportRenderFinishSchema, raw);
      const s = get(exportId as string);
      if (s.state !== 'video' || s.child === null || s.exited === null) throw new RenderSinkError('invalid_request', 'video not started');
      s.state = 'finishing';
      s.child.stdin.end();
      const code = await s.exited;
      if ((s.state as Session['state']) === 'cancelled') throw new RenderSinkError('cancelled', 'export cancelled');
      s.state = 'done';
      cleanup(s);
      await call('export.renderFinished', {
        projectId: s.projectId,
        exportId: s.exportId,
        ok: code === 0,
        ...(code === 0 ? {} : { message: safeMessage(s.stderrLast) }),
      });
    },

    /** From the renderer: kills ffmpeg and tells the engine. Idempotent for a finished or cancelled session. */
    async abort(raw: unknown): Promise<void> {
      const { exportId } = parseIds(ExportRenderAbortSchema, raw);
      const s = sessions.get(exportId as string);
      if (s === undefined) throw new RenderSinkError('invalid_request', 'unknown export');
      cancel(s, true);
    },

    /** From the engine (`export.abortRender`): kills ffmpeg; the engine already knows. */
    abortRender(exportId: string): void {
      const s = sessions.get(exportId);
      if (s !== undefined) cancel(s, false);
    },

    /** The window closed or reloaded: every open session is a renderer abort. */
    windowGone(): void {
      for (const s of sessions.values()) cancel(s, true);
    },
  };
}

export type ExportRenderSink = ReturnType<typeof createExportRenderSink>;
