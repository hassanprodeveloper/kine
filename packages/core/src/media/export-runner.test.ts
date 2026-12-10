// Export job runner (10 §7): stubbed ffmpeg for the logic, real ffmpeg (skipped without it) for the ProRes + EDL integration.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Event } from '@kine/schema';
import { emptyEditorProject, type EditorElement } from '@kine/schema';
import { writeEditorProject } from '../editor/store';
import { createExportRunner } from './export-runner';
import { makeRig, type Rig } from './export-test-rig';
import { exportArgs, exportClipName } from './export';
import { editorRenderArgs } from './editor-export';
import { FfmpegRunner, type MediaProbe, type Progress } from './ffmpeg';

const PROBE: MediaProbe = { width: 1920, height: 1080, fps: 24, durationMs: 4000, vcodec: 'h264', hasAudio: true, acodec: 'aac', container: 'mov,mp4,m4a,3gp,3g2,mj2' };
let rig: Rig;
let events: Event[];
beforeEach(() => {
  rig = makeRig();
  events = [];
  for (const t of ['export.updated', 'export.progress', 'notification.raised'] as const) rig.open.events.on(t, (e) => void events.push(e));
  rig.addShot({ scene: 'A', sceneKey: 'a0', shot: 's1', shotKey: 'a0', take: 1 });
  rig.addShot({ scene: 'A', sceneKey: 'a0', shot: 's2', shotKey: 'a1', take: null });
  rig.addShot({ scene: 'B', sceneKey: 'a1', shot: 's3', shotKey: 'a0', take: 2 });
});
afterEach(() => rig.dispose());

const dest = () => join(rig.dir, 'out');
const job = (kind: 'clips' | 'edl' | 'fcpxml' | 'editor', params: unknown, id = 'e1', outDir: string | null = dest()) => {
  if (outDir !== null) mkdirSync(outDir, { recursive: true });
  rig.open.tx((tx) => void tx.sqlite.prepare("INSERT INTO export_job (id,kind,params_json,state,progress,out_dir,tmp_rel_path,created_at,updated_at) VALUES (?,?,?,'queued',0,?,?,1,1)").run(id, kind, JSON.stringify(params), outDir, `tmp/export-${id}`));
};
const outPath = (id = 'e1') => row(id)['out_rel_path'] as string;
const row = (id = 'e1') => rig.open.tx((tx) => tx.sqlite.prepare('SELECT * FROM export_job WHERE id = ?').get(id) as Record<string, unknown>);
const CLIPS = { scope: { kind: 'project' }, format: 'mp4_h264' };

interface Call { args: string[]; signal?: AbortSignal | undefined }
function stub(over: { run?: (args: string[], o: { signal?: AbortSignal; onProgress?: (p: Progress) => void }) => Promise<void> } = {}) {
  const calls: Call[] = [];
  const order: string[] = [];
  const runner = {
    probe: async () => PROBE,
    run: async (args: string[], o: { signal?: AbortSignal; onProgress?: (p: Progress) => void } = {}) => {
      calls.push({ args, signal: o.signal });
      writeFileSync(args.at(-1)!, 'x');
      order.push(`run:${String((rig.open.tx((tx) => tx.sqlite.prepare("SELECT state FROM export_job WHERE id='e1'").get()) as { state: string }).state)}`);
      o.onProgress?.({ outTimeMs: 2000, speed: 1, done: false });
      await over.run?.(args, o);
    },
  };
  return { calls, order, runner };
}
const mk = (runner: ReturnType<typeof stub>['runner'], extra: Partial<Parameters<typeof createExportRunner>[0]> = {}) =>
  createExportRunner({ project: rig.open, runner, platform: 'darwin', now: () => 5, freeBytes: async () => 100 * 1024 ** 3, ...extra });

describe('export runner (stubbed ffmpeg)', () => {
  it('the job row exists before any ffmpeg call; one call per selected take with the T01 args and name; skipped listed; ends done at 100', async () => {
    job('clips', CLIPS);
    const s = stub();
    await mk(s.runner).start('e1');
    expect(s.order).toEqual(['run:running', 'run:running']); // the row was already there (queued -> running) when ffmpeg ran
    const tmp = join(rig.open.root, 'tmp/export-e1');
    expect(s.calls.map((c) => c.args)).toEqual([
      exportArgs('mp4_h264', PROBE, join(rig.open.root, 'assets/s1.mp4'), join(tmp, exportClipName({ sceneOrder: 1, shotOrder: 1, takeOrder: 1 }, 'mp4_h264')), 'darwin'),
      exportArgs('mp4_h264', PROBE, join(rig.open.root, 'assets/s3.mp4'), join(tmp, 'S002_SH01_T02.mp4'), 'darwin'),
    ]);
    expect(s.calls[0]!.args.at(-1)).toBe(join(tmp, 'S001_SH01_T01.mp4'));
    const r = row();
    expect(r).toMatchObject({ state: 'done', progress: 100, error_json: null });
    expect(r['out_rel_path']).toMatch(/\/out\/film_all_19700101-000000$/);
    expect(JSON.parse(r['params_json'] as string).skipped).toEqual([{ sceneOrder: 1, shotOrder: 2, shotId: 's2' }]);
  });

  it('progress is monotonic, below 100 until done, and ends at 100 with state done; export_done is raised', async () => {
    job('clips', CLIPS);
    await mk(stub().runner).start('e1');
    const pcts = events.filter((e) => e.type === 'export.progress').map((e) => (e.data as { pct: number }).pct);
    expect(pcts.length).toBeGreaterThan(1);
    expect([...pcts].sort((a, b) => a - b)).toEqual(pcts);
    expect(pcts.at(-1)).toBe(100);
    expect(pcts.slice(0, -1).every((p) => p < 100)).toBe(true);
    const upd = events.filter((e) => e.type === 'export.updated').map((e) => e.data as { state: string; progress: number });
    expect(upd[0]).toMatchObject({ state: 'running' });
    expect(upd.at(-1)).toMatchObject({ state: 'done', progress: 100 });
    expect(events.filter((e) => e.type === 'notification.raised').map((e) => (e.data as { kind: string }).kind)).toEqual(['export_done']);
  });

  it('cancel mid-run ends cancelled, aborts ffmpeg and removes the temp folder', async () => {
    job('clips', CLIPS);
    let started!: () => void;
    const running = new Promise<void>((r) => (started = r));
    const s = stub({
      run: (_a, o) =>
        new Promise<void>((_res, rej) => {
          writeFileSync(join(rig.open.root, 'tmp/export-e1/partial.mp4'), 'x');
          started();
          o.signal?.addEventListener('abort', () => rej(new Error('ffmpeg failed (cancelled)')));
        }),
    });
    const ex = mk(s.runner);
    const done = ex.start('e1');
    await running;
    expect(ex.cancel('e1')).toBe(true);
    await done;
    expect(row()).toMatchObject({ state: 'cancelled', error_json: null });
    expect(s.calls[0]!.signal?.aborted).toBe(true);
    expect(existsSync(join(rig.open.root, 'tmp/export-e1'))).toBe(false);
    expect(ex.cancel('e1')).toBe(false);
  });

  it('a failed encode ends failed with a 09 code and removes the temp folder', async () => {
    job('clips', CLIPS);
    const err = Object.assign(new Error('ffmpeg failed (exit 1): boom'), {});
    await mk(stub({ run: () => Promise.reject(err) }).runner).start('e1');
    const r = row();
    expect(r['state']).toBe('failed');
    expect(JSON.parse(r['error_json'] as string)).toMatchObject({ code: 'internal', retryable: false });
    expect(existsSync(join(rig.open.root, 'tmp/export-e1'))).toBe(false);
  });

  it('low disk fails with disk_full before any ffmpeg call', async () => {
    job('clips', CLIPS);
    const s = stub();
    await mk(s.runner, { freeBytes: async () => 1024 }).start('e1');
    expect(s.calls).toEqual([]);
    expect(JSON.parse(row()['error_json'] as string)).toMatchObject({ code: 'disk_full' });
  });

  it('a scope with no selected takes fails with invalid_request', async () => {
    job('clips', { scope: { kind: 'selection', cardIds: ['c-s2'] }, format: 'mp4_h264' });
    await mk(stub().runner).start('e1');
    expect(JSON.parse(row()['error_json'] as string)).toMatchObject({ code: 'invalid_request' });
  });

  it('a done job sits in <destination>/<film-slug>_<scope>_<timestamp>/ and the temp folder is gone', async () => {
    job('clips', CLIPS);
    await mk(stub().runner).start('e1');
    const p = outPath();
    expect(p.startsWith(join(dest(), `${basename(rig.open.root)}_all_`))).toBe(true);
    expect(readdirSync(p).sort()).toEqual(['Film_credits.txt', 'Film_cues.csv', 'S001_SH01_T01.mp4', 'S002_SH01_T02.mp4']);
    expect(existsSync(join(rig.open.root, 'tmp/export-e1'))).toBe(false);
    const last = events.filter((e) => e.type === 'export.updated').at(-1)!.data as { state: string; out_rel_path: string };
    expect(last).toMatchObject({ state: 'done', out_rel_path: p });
  });

  it('a missing destination fails with export_destination_missing and keeps the temp output; retry delivers it', async () => {
    const missing = join(rig.dir, 'later');
    job('clips', CLIPS, 'e1', null);
    rig.open.tx((tx) => void tx.sqlite.prepare('UPDATE export_job SET out_dir = ? WHERE id = ?').run(missing, 'e1'));
    const ex = mk(stub().runner);
    await ex.start('e1');
    expect(row()['state']).toBe('failed');
    expect(JSON.parse(row()['error_json'] as string)).toMatchObject({ code: 'export_destination_missing' });
    expect(existsSync(join(rig.open.root, 'tmp/export-e1'))).toBe(true);
    await ex.retryDelivery('e1'); // still missing: stays failed, output kept
    expect(row()['state']).toBe('failed');
    mkdirSync(missing);
    await ex.retryDelivery('e1');
    expect(row()['state']).toBe('done');
    expect(readdirSync(outPath()).length).toBe(4);
    expect(existsSync(join(rig.open.root, 'tmp/export-e1'))).toBe(false);
  });

  it('no destination at all fails with export_destination_missing', async () => {
    job('clips', CLIPS, 'e1', null);
    await mk(stub().runner).start('e1');
    expect(JSON.parse(row()['error_json'] as string)).toMatchObject({ code: 'export_destination_missing' });
  });

  it('sidecars: a clips export writes the cue list and credits beside the video; sidecars:false and timeline jobs write none (V16-T06)', async () => {
    job('clips', CLIPS, 'e1');
    job('clips', { ...CLIPS, sidecars: false }, 'e2');
    job('edl', { scope: { kind: 'project' }, format: 'edl' }, 'e3');
    for (const id of ['e1', 'e2', 'e3']) await mk(stub().runner).start(id);
    const names = (id: string) => readdirSync(outPath(id)).filter((n) => /_cues\.csv$|_credits\.txt$|\.srt$/.test(n)).sort();
    expect(names('e1')).toEqual(['Film_credits.txt', 'Film_cues.csv']);
    expect(readFileSync(join(outPath('e1'), 'Film_cues.csv'), 'utf8')).toMatch(/^start_sec,end_sec,kind/);
    expect(names('e2')).toEqual([]);
    expect(names('e3')).toEqual([]);
  });

  it('a delivered clips export rewrites deliverable/manifest.json; an EDL export does not (V11-T03)', async () => {
    job('edl', { scope: { kind: 'project' }, format: 'edl' }, 'e3');
    await mk(stub().runner).start('e3');
    expect(existsSync(join(rig.open.root, 'deliverable'))).toBe(false);
    job('clips', CLIPS, 'e1');
    await mk(stub().runner).start('e1');
    expect(JSON.parse(readFileSync(join(rig.open.root, 'deliverable/manifest.json'), 'utf8'))).toMatchObject({ version: 1, film: 'Film' });
    expect(existsSync(join(rig.open.root, 'deliverable/CREDITS.md'))).toBe(true);
  });

  it('sidecar times follow the video: a skipped shot drops out, a selection scope keeps only its scenes, and the file name is sanitised (V16-T06)', async () => {
    rig.addShot({ scene: 'A', sceneKey: 'a0', shot: 's4', shotKey: 'a2', take: 3 });
    rig.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,dialogue,refs_json) VALUES ('s4:1','s4',1,0,4,'x','Hello there','[]')").run();
      tx.sqlite.prepare("UPDATE project SET name = 'My/Film: v1'").run();
    });
    job('clips', { scope: { kind: 'scenes', sceneIds: ['A'] }, format: 'mp4_h264' });
    await mk(stub().runner).start('e1');
    expect(row()['state']).toBe('done');
    // s1 (4 s) is in the video, s2 has no take, s4 follows s1 in the video: 4 s, not 8 s.
    expect(readFileSync(join(outPath(), 'My_Film_ v1.srt'), 'utf8')).toBe('1\n00:00:04,000 --> 00:00:08,000\nHello there\n');
    const cues = readFileSync(join(outPath(), 'My_Film_ v1_cues.csv'), 'utf8');
    expect(cues).not.toContain(',s2,');
    expect(cues).not.toContain('S_B');
    expect(cues).toContain('4.000,8.000,cut,A,s4,1,');
  });

  it('timeline job writes the EDL with the clip names and copies the clips', async () => {
    job('edl', { scope: { kind: 'project' }, format: 'edl' });
    await mk(stub().runner).start('e1');
    expect(row()['state']).toBe('done');
    const tmp = outPath();
    expect(readdirSync(tmp).sort()).toEqual(['Film.edl', 'S001_SH01_T01.mp4', 'S002_SH01_T02.mp4']);
    const edl = readFileSync(join(tmp, 'Film.edl'), 'utf8');
    expect(edl).toContain('* FROM CLIP NAME: S001_SH01_T01.mp4');
    expect(edl).toContain('S0010101');
  });
});

const T = 120_000;
const vidEl = (id: string, assetId: string, startTime: number, duration: number, trimStart = 0): EditorElement => ({
  id, type: 'video', name: '', assetId, muted: false, source: null, startTime, duration, trimStart, trimEnd: 0, hidden: false, origin: 'user',
});
/** Writes the film's editor document: main track elements, plus optionally an overlay text (render path). */
function setDoc(main: EditorElement[], text = false): void {
  const d = emptyEditorProject();
  d.tracks.main.elements = main;
  if (text) d.tracks.overlay = [{ id: 'o', name: 'o', muted: false, hidden: false, elements: [{ id: 't', type: 'text', name: '', content: 'x', startTime: 0, duration: T, trimStart: 0, trimEnd: 0, hidden: false, origin: 'user' } as EditorElement] }];
  rig.open.tx((tx) => void writeEditorProject(tx.sqlite, d, (tx.sqlite.prepare('SELECT rev FROM editor_project').get() as { rev: number } | undefined)?.rev ?? 0, 1));
}
const EDITOR = (path: 'fast' | 'render' = 'fast') => ({ format: 'mp4_h264', path, sidecars: false });

describe('export runner: editor jobs (A-E4-2/3)', () => {
  const trimmed = () => setDoc([vidEl('a', 'a-s1', 0, 2 * T, T), vidEl('b', 'a-s3', 2 * T, 3 * T)]);

  it('a fast job goes queued -> running -> done with monotonic progress and one <base>.mp4, no sidecars', async () => {
    trimmed();
    job('editor', EDITOR());
    const s = stub();
    await mk(s.runner).start('e1');
    expect(row()['state']).toBe('done');
    const p = outPath();
    expect(p.startsWith(join(dest(), `${basename(rig.open.root)}_edit_`))).toBe(true);
    expect(readdirSync(p)).toEqual(['Film.mp4']);
    expect(existsSync(join(rig.open.root, 'tmp/export-e1'))).toBe(false);
    const states = events.filter((e) => e.type === 'export.updated').map((e) => (e.data as { state: string }).state);
    expect(states[0]).toBe('running');
    expect(states.at(-1)).toBe('done');
    const pcts = events.filter((e) => e.type === 'export.progress').map((e) => (e.data as { pct: number }).pct);
    expect(pcts.length).toBeGreaterThan(1);
    expect([...pcts].sort((x, y) => x - y)).toEqual(pcts);
    expect(pcts.at(-1)).toBe(100);
    expect(s.calls).toHaveLength(3); // two segments, one join
    expect(s.calls[0]!.args.slice(1, 5)).toEqual(['-ss', '1', '-t', '2']);
    expect(events.find((e) => e.type === 'notification.raised')!.data).toMatchObject({ body: 'Film exported' });
  });

  it('cancel ends cancelled and removes the temp folder', async () => {
    trimmed();
    job('editor', EDITOR());
    let started!: () => void;
    const running = new Promise<void>((r) => (started = r));
    const s = stub({
      run: (_a, o) =>
        new Promise<void>((_res, rej) => {
          started();
          o.signal?.addEventListener('abort', () => rej(new Error('cancelled')));
        }),
    });
    const ex = mk(s.runner);
    const done = ex.start('e1');
    await running;
    expect(ex.cancel('e1')).toBe(true);
    await done;
    expect(row()['state']).toBe('cancelled');
    expect(existsSync(join(rig.open.root, 'tmp/export-e1'))).toBe(false);
  });

  it('an edit that empties the timeline before the run fails timeline_changed', async () => {
    setDoc([]);
    job('editor', EDITOR());
    await mk(stub().runner).start('e1');
    expect(row()['state']).toBe('failed');
    expect(JSON.parse(row()['error_json'] as string).message).toMatch(/^timeline_changed:/);
  });

  it('an edit that changes the path before the run fails timeline_changed', async () => {
    setDoc([vidEl('a', 'a-s1', 0, T)], true);
    job('editor', EDITOR('fast'));
    await mk(stub().runner).start('e1');
    expect(JSON.parse(row()['error_json'] as string).message).toMatch(/^timeline_changed:/);
  });

  it('retryDelivery of an editor job does not read the takes', async () => {
    trimmed();
    job('editor', EDITOR());
    rig.open.tx((tx) => void tx.sqlite.prepare("UPDATE export_job SET state = 'failed' WHERE id = 'e1'").run());
    mkdirSync(join(rig.open.root, 'tmp/export-e1'), { recursive: true });
    writeFileSync(join(rig.open.root, 'tmp/export-e1/Film.mp4'), 'x');
    await mk(stub().runner).retryDelivery('e1');
    expect(row()['state']).toBe('done');
  });
});

const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const bundleDir = process.env['KINE_FFMPEG_DIR'] ?? '';
const exe = process.platform === 'win32' ? '.exe' : '';
const ffmpegPath = bundleDir && works(join(bundleDir, `ffmpeg${exe}`)) ? join(bundleDir, `ffmpeg${exe}`) : works('ffmpeg') ? 'ffmpeg' : '';
const ffprobePath = bundleDir && ffmpegPath.startsWith(bundleDir) ? join(bundleDir, `ffprobe${exe}`) : 'ffprobe';

describe('export runner: render path (A-E4-4/5)', () => {
  const TIMEOUT = 60_000;
  let fire: (() => void) | undefined;
  let cleared: unknown[];
  const fakeTimers = {
    setTimeout: (cb: () => void, ms: number) => {
      if (ms === TIMEOUT) fire = cb;
      return ms;
    },
    clearTimeout: (h: unknown) => void cleared.push(h),
  };
  let aborted: string[];
  let probeMs: number;
  beforeEach(() => {
    fire = undefined;
    cleared = [];
    aborted = [];
    probeMs = 2000;
  });
  const mkr = () => {
    const runner = { probe: async (f: string) => (f.endsWith('.mp4') && f.includes('tmp/export-') ? { ...PROBE, durationMs: probeMs } : PROBE), run: async () => undefined };
    return mk(runner as never, { timers: fakeTimers, ffmpegPath: '/bin/ffmpeg', abortRender: (id) => void aborted.push(id) });
  };
  const tmpDir = () => join(rig.open.root, 'tmp/export-e1');
  /** 2 s of video (48 frames at 24 fps) plus an overlay text, so the plan takes the render path. */
  const start = async () => {
    setDoc([vidEl('a', 'a-s1', 0, 2 * T)], true);
    job('editor', EDITOR('render'));
    const ex = mkr();
    const done = ex.start('e1');
    await vi.waitFor(() => expect(row()['state']).toBe('running'));
    return { ex, done };
  };

  it('a render job goes running and waits', async () => {
    const { ex, done } = await start();
    let settled = false;
    void done.then(() => (settled = true));
    await new Promise((r) => setTimeout(r, 20));
    expect(settled).toBe(false);
    expect(row()['state']).toBe('running');
    ex.cancel('e1');
    await done;
  });

  it('renderTarget: even size at the project aspect and fps, the plan\'s frames, paths in the temp folder, stable', async () => {
    rig.open.tx((tx) => void tx.sqlite.prepare("UPDATE project SET settings_json = json_set(settings_json, '$.aspect', '4:3', '$.timelineFps', 25)").run());
    const { ex, done } = await start();
    const t = await ex.renderTarget('e1');
    expect(t).toMatchObject({ ffmpegPath: '/bin/ffmpeg', height: 1080, width: 1440, fps: 25, durationFrames: 50, sampleRate: 48000, channels: 2 });
    expect(t.width % 2 + t.height % 2).toBe(0);
    expect(t.audioAbs).toBe(join(tmpDir(), 'audio.pcm'));
    expect(t.outAbs).toBe(join(tmpDir(), 'Film.mp4'));
    expect(t.args).toEqual(editorRenderArgs('mp4_h264', { width: 1440, height: 1080, fps: 25 }, t.audioAbs, t.outAbs, 'darwin'));
    expect(await ex.renderTarget('e1')).toBe(t);
    ex.cancel('e1');
    await done;
  });

  it('renderTarget of an unknown job is invalid_request', async () => {
    await expect(mkr().renderTarget('nope')).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });

  it('progress 10, 5, 40 emits 10 and 40 only, and never 100', async () => {
    const { ex, done } = await start();
    await ex.renderTarget('e1');
    events.length = 0;
    for (const p of [10, 5, 40, 150]) ex.renderProgress('e1', p);
    expect(events.filter((e) => e.type === 'export.progress').map((e) => (e.data as { pct: number }).pct)).toEqual([10, 40, 99]);
    ex.cancel('e1');
    await done;
  });

  it('renderFinished ok with the right duration delivers <base>.mp4 without audio.pcm', async () => {
    const { ex, done } = await start();
    const t = await ex.renderTarget('e1');
    writeFileSync(t.outAbs, 'x');
    writeFileSync(t.audioAbs, 'x');
    await ex.renderFinished('e1', true);
    await done;
    expect(row()['state']).toBe('done');
    expect(readdirSync(outPath())).toEqual(['Film.mp4']);
    expect(existsSync(tmpDir())).toBe(false);
  });

  it('a short file fails with internal "Rendered file is shorter than the timeline"', async () => {
    probeMs = 1000;
    const { ex, done } = await start();
    const t = await ex.renderTarget('e1');
    writeFileSync(t.outAbs, 'x');
    await ex.renderFinished('e1', true);
    await done;
    expect(row()['state']).toBe('failed');
    expect(JSON.parse(row()['error_json'] as string)).toMatchObject({ code: 'internal', message: 'Rendered file is shorter than the timeline' });
  });

  it('renderFinished !ok fails with the message and removes the temp folder', async () => {
    const { ex, done } = await start();
    await ex.renderTarget('e1');
    await ex.renderFinished('e1', false, 'ffmpeg exited 1');
    await done;
    expect(row()['state']).toBe('failed');
    expect(JSON.parse(row()['error_json'] as string).message).toBe('ffmpeg exited 1');
    expect(existsSync(tmpDir())).toBe(false);
  });

  it('cancel asks main to abort once and ends cancelled', async () => {
    const { ex, done } = await start();
    expect(ex.cancel('e1')).toBe(true);
    await done;
    expect(aborted).toEqual(['e1']);
    expect(row()['state']).toBe('cancelled');
    expect(existsSync(tmpDir())).toBe(false);
  });

  it('no renderTarget within 60 s fails with "The editor did not start rendering"', async () => {
    const { done } = await start();
    expect(fire).toBeDefined();
    fire!();
    await done;
    expect(row()['state']).toBe('failed');
    expect(JSON.parse(row()['error_json'] as string)).toMatchObject({ code: 'internal', message: 'The editor did not start rendering' });
  });

  it('renderTarget stops the 60 s watchdog', async () => {
    const { ex, done } = await start();
    await ex.renderTarget('e1');
    expect(cleared).toContain(TIMEOUT);
    ex.cancel('e1');
    await done;
  });
});

describe.skipIf(ffmpegPath === '')('export runner (real ffmpeg)', () => {
  it('exports ProRes 422 as a probe-able prores MOV and an EDL naming the clip', async () => {
    const proc = { spawn: async (file: string, args: string[]) => { const x = spawnSync(file, args, { encoding: 'utf8' }); return { code: x.status, signal: null, stdout: x.stdout, stderr: x.stderr }; } };
    const runner = new FfmpegRunner({ process: proc as never, ffmpegPath, ffprobePath, platform: 'linux' });
    const src = join(rig.open.root, 'assets/s1.mp4');
    expect(spawnSync(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=1', '-c:v', 'prores_ks', '-profile:v', '2', '-f', 'mov', src]).status).toBe(0);
    job('clips', { scope: { kind: 'scenes', sceneIds: ['A'] }, format: 'mov_prores_422' }, 'm1');
    job('edl', { scope: { kind: 'scenes', sceneIds: ['A'] }, format: 'edl' }, 'd1');
    const ex = createExportRunner({ project: rig.open, runner, platform: process.platform, now: () => 5 });
    await ex.start('m1');
    await ex.start('d1');
    expect(row('m1')['state']).toBe('done');
    const mov = join(outPath('m1'), 'S001_SH01_T01.mov');
    expect((await runner.probe(mov)).vcodec).toBe('prores');
    expect(row('d1')['state']).toBe('done');
    expect(readFileSync(join(outPath('d1'), 'Film.edl'), 'utf8')).toContain('S001_SH01_T01.mp4');
  });
});
