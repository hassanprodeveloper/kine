import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { RENDER_MAX_IN_FLIGHT } from '@kine/schema';
import { createExportRenderSink, safeMessage, toBuffer, type SinkChild, type SinkWritable } from './export-render';

const W = 4;
const H = 2;
const FRAME = W * H * 4;

class FakeStdin extends EventEmitter {
  writes = 0;
  ended = false;
  bytes = 0;
  write(b: Buffer): boolean {
    this.writes += 1;
    this.bytes += b.byteLength;
    if (this.writes % 3 === 0) {
      setTimeout(() => this.emit('drain'), 0);
      return false;
    }
    return true;
  }
  end(cb?: () => void): void {
    this.ended = true;
    cb?.();
  }
}

class FakeChild extends EventEmitter {
  stdin = new FakeStdin();
  stderr = new EventEmitter();
  stdout = new EventEmitter();
  killed = false;
  kill(): void {
    this.killed = true;
    this.emit('exit', null);
  }
  /** What ffmpeg does once its stdin closes. */
  exitOnEnd(code: number, err = ''): void {
    const end = this.stdin.end.bind(this.stdin);
    this.stdin.end = (cb?: () => void): void => {
      end(cb);
      if (err !== '') this.stderr.emit('data', Buffer.from(err));
      setTimeout(() => this.emit('exit', code), 0);
    };
  }
}

function setup(opts: { durationFrames?: number } = {}) {
  const child = new FakeChild();
  const audio = new FakeStdin();
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const rm = vi.fn(async () => undefined);
  const spawned: unknown[][] = [];
  const spawn = (cmd: string, args: string[], o: unknown): SinkChild => {
    spawned.push([cmd, args, o]);
    return child as unknown as SinkChild;
  };
  const sink = createExportRenderSink({
    callEngine: async (method, params) => {
      calls.push({ method, params: params as Record<string, unknown> });
      if (method === 'export.renderTarget') {
        return { ffmpegPath: '/bin/ffmpeg', args: ['-i', 'pipe:0'], audioAbs: '/data/p/a.pcm', outAbs: '/data/p/o.mp4', width: W, height: H, fps: 24, durationFrames: opts.durationFrames ?? 10, sampleRate: 48000, channels: 2 };
      }
      return null;
    },
    spawn: spawn as never,
    fs: { createWriteStream: () => audio as unknown as SinkWritable, rm },
    now: () => 0,
  });
  return { sink, child, audio, calls, rm, spawned };
}
const frame = (): ArrayBuffer => new ArrayBuffer(FRAME);
const ids = { projectId: 'p', exportId: 'e1' };
const wait = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function toVideo(t: ReturnType<typeof setup>): Promise<void> {
  await t.sink.open(ids);
  await t.sink.startVideo({ exportId: 'e1' });
}

describe('export render sink (E4-T03b)', () => {
  it('open returns the target and no paths', async () => {
    const t = setup();
    const r = await t.sink.open(ids);
    expect(r).toEqual({ width: W, height: H, fps: 24, durationFrames: 10, sampleRate: 48000, channels: 2 });
    expect(JSON.stringify(r)).not.toMatch(/data|ffmpeg|\.pcm|\.mp4/);
    expect(t.calls[0]).toEqual({ method: 'export.renderTarget', params: ids });
  });

  it('refuses an invalid payload and an unknown session', async () => {
    const t = setup();
    await expect(t.sink.open({ projectId: 'p' })).rejects.toThrow(/invalid_request/);
    await expect(t.sink.writeAudio({ exportId: 'nope', pcm: new ArrayBuffer(4) })).rejects.toThrow(/invalid_request/);
    await expect(t.sink.writeFrame({ exportId: 'nope', rgba: frame(), extra: 1 })).rejects.toThrow(/invalid_request/);
  });

  it('audio writes wait for drain', async () => {
    const t = setup();
    await t.sink.open(ids);
    const done: number[] = [];
    const ps = [1, 2, 3].map((n) => t.sink.writeAudio({ exportId: 'e1', pcm: new ArrayBuffer(8) }).then(() => done.push(n)));
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toEqual([1, 2]); // the 3rd write returned false: it waits for drain
    await Promise.all(ps);
    expect(done).toEqual([1, 2, 3]);
    expect(t.audio.bytes).toBe(24);
  });

  it('startVideo ends audio then spawns without a shell', async () => {
    const t = setup();
    await toVideo(t);
    expect(t.audio.ended).toBe(true);
    expect(t.spawned).toEqual([['/bin/ffmpeg', ['-i', 'pipe:0'], { shell: false, stdio: ['pipe', 'pipe', 'pipe'] }]]);
    await expect(t.sink.writeAudio({ exportId: 'e1', pcm: new ArrayBuffer(4) })).rejects.toThrow(/invalid_request/);
  });

  it('refuses a frame of the wrong size', async () => {
    const t = setup();
    await toVideo(t);
    await expect(t.sink.writeFrame({ exportId: 'e1', rgba: new ArrayBuffer(FRAME - 1) })).rejects.toThrow(/invalid_request/);
    expect(t.child.stdin.writes).toBe(0);
  });

  it('holds at most RENDER_MAX_IN_FLIGHT frames over a 10 000-frame run', async () => {
    const t = setup({ durationFrames: 10_000 });
    await toVideo(t);
    let peak = 0;
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < 10_000) {
        next += 1;
        const p = t.sink.writeFrame({ exportId: 'e1', rgba: frame() });
        peak = Math.max(peak, t.sink.heldBytes());
        await p;
      }
    };
    await Promise.all(Array.from({ length: RENDER_MAX_IN_FLIGHT }, worker));
    expect(t.child.stdin.writes).toBe(10_000);
    expect(peak).toBeLessThanOrEqual(2 * FRAME);
    expect(t.sink.heldBytes()).toBe(0);
  });

  it('reports progress once per whole percent, at most 99', async () => {
    const t = setup({ durationFrames: 200 });
    await toVideo(t);
    for (let i = 0; i < 200; i++) await t.sink.writeFrame({ exportId: 'e1', rgba: frame() });
    const pcts = t.calls.filter((c) => c.method === 'export.renderProgress').map((c) => c.params['pct']);
    expect(pcts).toEqual(Array.from({ length: 99 }, (_, i) => i + 1));
  });

  it('finish with code 0 reports ok', async () => {
    const t = setup();
    await toVideo(t);
    t.child.exitOnEnd(0);
    await t.sink.writeFrame({ exportId: 'e1', rgba: frame() });
    await t.sink.finish({ exportId: 'e1' });
    expect(t.child.stdin.ended).toBe(true);
    expect(t.calls.at(-1)).toEqual({ method: 'export.renderFinished', params: { projectId: 'p', exportId: 'e1', ok: true } });
    expect(t.rm).toHaveBeenCalledWith('/data/p/a.pcm');
  });

  it('finish with code 1 reports ok:false and a message with no path', async () => {
    const t = setup();
    await toVideo(t);
    t.child.exitOnEnd(1, 'x\n/Users/me/films/p/o.mp4: Invalid data found C:\\a\\b.mp4');
    await t.sink.finish({ exportId: 'e1' });
    const last = t.calls.at(-1)!;
    expect(last.params['ok']).toBe(false);
    expect(String(last.params['message'])).toBe('<path> Invalid data found <path>');
    expect(String(last.params['message'])).not.toMatch(/Users|films|\\|\//);
  });

  it('an engine abortRender kills ffmpeg and the next write rejects cancelled', async () => {
    const t = setup();
    await toVideo(t);
    t.sink.abortRender('e1');
    expect(t.child.killed).toBe(true);
    await expect(t.sink.writeFrame({ exportId: 'e1', rgba: frame() })).rejects.toThrow(/cancelled/);
    await expect(t.sink.finish({ exportId: 'e1' })).rejects.toThrow(/cancelled/);
    expect(t.calls.some((c) => c.method === 'export.renderFinished')).toBe(false);
  });

  it('a renderer abort rejects a pending write and tells the engine', async () => {
    const t = setup();
    await toVideo(t);
    for (let i = 0; i < 2; i++) await t.sink.writeFrame({ exportId: 'e1', rgba: frame() });
    const pending = t.sink.writeFrame({ exportId: 'e1', rgba: frame() }); // the 3rd write waits for drain
    const asserted = expect(pending).rejects.toThrow(/cancelled/);
    await t.sink.abort({ exportId: 'e1' });
    await asserted;
    expect(t.child.killed).toBe(true);
    expect(t.calls.at(-1)).toEqual({ method: 'export.renderFinished', params: { projectId: 'p', exportId: 'e1', ok: false, message: 'cancelled' } });
    await wait();
    expect(t.sink.heldBytes()).toBe(0);
  });

  it('a window close kills ffmpeg and reports ok:false', async () => {
    const t = setup();
    await toVideo(t);
    t.sink.windowGone();
    expect(t.child.killed).toBe(true);
    expect(t.calls.at(-1)?.params).toMatchObject({ ok: false, message: 'cancelled' });
  });

  it('a window close during the audio phase also cleans up', async () => {
    const t = setup();
    await t.sink.open(ids);
    t.sink.windowGone();
    expect(t.audio.ended).toBe(true);
    expect(t.rm).toHaveBeenCalled();
  });
});

describe('toBuffer', () => {
  it('normalizes ArrayBuffer, Uint8Array and Buffer without copying', () => {
    const ab = new Uint8Array([1, 2, 3, 4, 5, 6]).buffer;
    expect([...toBuffer(ab)]).toEqual([1, 2, 3, 4, 5, 6]);
    expect([...toBuffer(new Uint8Array(ab, 2, 3))]).toEqual([3, 4, 5]);
    const b = Buffer.from([9, 8, 7]);
    expect([...toBuffer(b)]).toEqual([9, 8, 7]);
    expect(toBuffer(ab).buffer).toBe(ab);
    expect(() => toBuffer('x')).toThrow(/invalid_request/);
  });
});

describe('safeMessage', () => {
  it('caps at 300 chars and falls back when empty', () => {
    expect(safeMessage('a'.repeat(500))).toHaveLength(300);
    expect(safeMessage('')).toBe('ffmpeg failed');
  });
});
