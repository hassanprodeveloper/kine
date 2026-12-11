// media.import (V14-T06): copy untouched, probe, attach as an imported take or a shot reference. The probe is faked for the
// logic tests; the ProRes MOV test makes a real clip with ffmpeg and skips without it (like sample-frames.test.ts).
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { downloadProbe, FfmpegRunner } from '../../media/ffmpeg';
import { findMissingWork } from '../../media/media.module';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject } from '../../project/service';
import type { ProbeInfo } from '../../storage/download';
import downloaderModule from '../../storage/downloader.module';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-import-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  open: OpenProject;
  probe: { fn: (file: string) => Promise<ProbeInfo | void> };
  pick: { path: string | null };
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  shotId: string;
  cardId: string;
}

async function boot(): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const rig = { pick: { path: null }, probe: { fn: () => Promise.resolve({ width: 1920, height: 1080, durationMs: 2000, codec: 'prores', container: 'mov' }) } } as unknown as Rig;
  let projects!: import('../../project/service').ProjectService;
  const fakes = defineModule({
    id: 'fakes',
    dependsOn: ['project', 'downloader'],
    init: (c) => {
      projects = c.get('projects');
      c.provide('credentials', fakeCredentials() as never);
      c.provide('hostRpc', { call: () => Promise.resolve({ path: rig.pick.path }) } as never);
      c.get('downloader').setProbe((f) => rig.probe.fn(f));
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, downloaderModule, fakes],
  });
  engines.push(engine);
  const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 200; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('project.create', { name: 'Imp' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  rig.open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  rig.call = (type, payload) => call(type, payload, stream);
  rig.ok = async <T>(type: string, payload: unknown) => {
    const r = await call(type, payload, stream);
    if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
    return r.data as T;
  };
  const scene = await rig.ok<{ id: string }>('scene.create', { slugline: 'INT. ROOM - DAY' });
  await rig.ok('scene.approve', { sceneId: scene.id });
  await rig.ok('scene.generateVideos', { sceneId: scene.id });
  const shot = await rig.ok<{ shotId: string; cardId: string }>('shot.create', { sceneId: scene.id, prompt: 'A walk.', durationSec: 5 });
  rig.shotId = shot.shotId;
  rig.cardId = shot.cardId;
  return rig;
}

const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const source = (name: string, bytes: Buffer): string => {
  mkdirSync(join(dir, 'src'), { recursive: true });
  const p = join(dir, 'src', name);
  writeFileSync(p, bytes);
  return p;
};
/** A tiny valid 16-bit mono PCM WAV (0.1 s of silence). */
const wav = (): Buffer => {
  const data = Buffer.alloc(1600);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(8000, 24); h.writeUInt32LE(16000, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
};
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');
const filesUnder = (root: string): string[] =>
  readdirSync(root, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));

describe('media.import', () => {
  it('is registered on the project stream with schemas', () => {
    expect(discoverCommands().get('media.import')?.stream).toBe('project');
    expect(commandSchemas['media.import']).toBeDefined();
  });

  it('copies the bytes untouched and makes a ready imported take that take.approve accepts', async () => {
    const r = await boot();
    const events: unknown[] = [];
    r.open.events.on('asset.updated', (e) => void events.push({ id: e.entityId, role: e.data.role, kind: e.data.kind, state: e.data.state }));
    const bytes = Buffer.from('not really a mov, the probe is faked '.repeat(1000));
    const out = await r.ok<{ assetId: string; takeId: string }>('media.import', { kind: 'video', role: 'take', target: { cardId: r.cardId }, path: source('a.mov', bytes) });
    const a = rows(r, 'SELECT * FROM asset WHERE id = ?', out.assetId)[0]!;
    expect(a).toMatchObject({ role: 'take', kind: 'video', origin: 'imported', state: 'ready', sha256: sha(bytes), size_bytes: bytes.length, width: 1920 });
    expect(sha(readFileSync(join(r.open.root, a.rel_path as string)))).toBe(sha(bytes));
    const t = rows(r, 'SELECT * FROM take WHERE id = ?', out.takeId)[0]!;
    expect(t).toMatchObject({ status: 'ready', model_id: null, output_asset_id: out.assetId, number: 1 });
    expect(rows(r, 'SELECT * FROM attempt WHERE take_id = ?', out.takeId)).toEqual([]);
    expect(rows(r, 'SELECT current_take_id, take_count FROM card WHERE id = ?', r.cardId)[0]).toEqual({ current_take_id: out.takeId, take_count: 1 });
    // Proxy and poster: the media module reacts to this committed ready video-take `asset.updated`, and the boot scan finds it too.
    expect(events).toContainEqual({ id: out.assetId, role: 'take', kind: 'video', state: 'ready' });
    expect(findMissingWork(r.open, true)).toEqual([{ id: out.assetId, probe: false, poster: true, proxy: true, lastFrame: true }]);
    expect((await r.call('take.approve', { takeId: out.takeId })).ok).toBe(true);
  });

  it('refuses an undecodable file: no asset row, no take, no file left', async () => {
    const r = await boot();
    r.probe.fn = () => Promise.reject(new Error('Invalid data'));
    const res = await r.call('media.import', { kind: 'video', role: 'take', target: { cardId: r.cardId }, path: source('bad.mp4', Buffer.from('junk')) });
    expect(res.ok).toBe(false);
    expect(rows(r, 'SELECT id FROM asset')).toEqual([]);
    expect(rows(r, 'SELECT id FROM take')).toEqual([]);
    expect(filesUnder(r.open.root).filter((f) => /\.(mp4|mov|part)$/.test(f))).toEqual([]);
  });

  it('adds an image as a shot reference that shows in the shot request references', async () => {
    const r = await boot();
    r.probe.fn = () => Promise.resolve({ width: 64, height: 64 });
    const out = await r.ok<{ assetId: string }>('media.import', { kind: 'image', role: 'reference', target: { shotId: r.shotId }, path: source('ref.png', Buffer.from('png')) });
    const spec = JSON.parse(rows(r, 'SELECT spec_json FROM shot WHERE id = ?', r.shotId)[0]!.spec_json as string) as { references: { assetId: string }[] };
    expect(spec.references.map((x) => x.assetId)).toEqual([out.assetId]);
    expect(rows(r, 'SELECT role FROM asset WHERE id = ?', out.assetId)[0]).toEqual({ role: 'import' });
  });

  it('adds an image to a look: import asset stored, id in references_json, carried by sheet.generate', async () => {
    const r = await boot();
    r.probe.fn = () => Promise.resolve({ width: 64, height: 64 });
    const c = await r.ok<{ lookId: string }>('subject.create', { kind: 'prop', name: 'Key' });
    const a = await r.ok<{ assetId: string }>('media.import', { kind: 'image', role: 'reference', target: { lookId: c.lookId }, path: source('one.png', Buffer.from('one')) });
    const b = await r.ok<{ assetId: string }>('media.import', { kind: 'image', role: 'reference', target: { lookId: c.lookId }, path: source('two.png', Buffer.from('two')) });
    expect(rows(r, 'SELECT role, origin, state FROM asset WHERE id = ?', a.assetId)[0]).toEqual({ role: 'import', origin: 'imported', state: 'ready' });
    expect(JSON.parse(rows(r, 'SELECT references_json AS j FROM look WHERE id = ?', c.lookId)[0]!.j as string)).toEqual([a.assetId, b.assetId]);
    const { takeIds } = await r.ok<{ takeIds: string[] }>('sheet.generate', { lookId: c.lookId, modelId: 'seedream-5.5' });
    const req = JSON.parse(rows(r, 'SELECT request_json FROM take WHERE id = ?', takeIds[0])[0]!.request_json as string) as { references: { assetId: string }[] };
    expect(req.references.map((x) => x.assetId)).toEqual([a.assetId, b.assetId]);
  });

  it('an editor target stores an image import attached to nothing and answers its assetId', async () => {
    const r = await boot();
    r.probe.fn = () => Promise.resolve({ width: 64, height: 64 });
    const before = rows(r, 'SELECT COUNT(*) AS n FROM take')[0];
    const out = await r.ok<{ assetId: string }>('media.import', { kind: 'image', role: 'reference', target: { editor: true }, path: source('ed.png', Buffer.from('png')) });
    const row = rows(r, 'SELECT role, origin, state, rel_path FROM asset WHERE id = ?', out.assetId)[0]!;
    expect(row).toEqual({ role: 'import', origin: 'imported', state: 'ready', rel_path: `imports/${out.assetId}.png` });
    expect(existsSync(join(r.open.root, row.rel_path as string))).toBe(true);
    expect(rows(r, 'SELECT COUNT(*) AS n FROM take')[0]).toEqual(before);
  });

  it('an editor target refuses a video and a take role, writing nothing', async () => {
    const r = await boot();
    const before = rows(r, 'SELECT COUNT(*) AS n FROM asset')[0];
    const v = await r.call('media.import', { kind: 'video', role: 'reference', target: { editor: true }, path: source('v.mp4', Buffer.from('v')) });
    expect(v.ok ? 'ok' : v.error.message).toBe('an editor import must be an image or audio');
    const t = await r.call('media.import', { kind: 'image', role: 'take', target: { editor: true }, path: source('t.png', Buffer.from('t')) });
    expect(t.ok ? 'ok' : t.error.code).toBe('invalid_request');
    expect(rows(r, 'SELECT COUNT(*) AS n FROM asset')[0]).toEqual(before);
  });

  it('an editor target with a cancelled dialog answers assetId null', async () => {
    const r = await boot();
    const out = await r.ok<{ assetId: string | null }>('media.import', { kind: 'image', role: 'reference', target: { editor: true } });
    expect(out.assetId).toBeNull();
  });

  it('an editor target imports a WAV as a ready audio asset with its duration and name', async () => {
    const r = await boot();
    const events: Array<{ id: string; kind: unknown; state: unknown }> = [];
    r.open.events.on('asset.updated', (e) => void events.push({ id: e.entityId, kind: e.data.kind, state: e.data.state }));
    const out = await r.ok<{ assetId: string; durationMs: number; name: string }>('media.import', { kind: 'audio', role: 'reference', target: { editor: true }, path: source('Tone.wav', wav()) });
    expect(out).toMatchObject({ durationMs: 2000, name: 'Tone' });
    const row = rows(r, 'SELECT kind, role, state, mime, duration_ms, rel_path FROM asset WHERE id = ?', out.assetId)[0]!;
    expect(row).toEqual({ kind: 'audio', role: 'import', state: 'ready', mime: 'audio/wav', duration_ms: 2000, rel_path: `imports/${out.assetId}.wav` });
    expect(existsSync(join(r.open.root, row.rel_path as string))).toBe(true);
    expect(events).toEqual([{ id: out.assetId, kind: 'audio', state: 'ready' }]);
  });

  it('refuses audio for a card or shot target, and an audio file picked as an image', async () => {
    const r = await boot();
    const before = rows(r, 'SELECT COUNT(*) AS n FROM asset')[0];
    const a = await r.call('media.import', { kind: 'audio', role: 'reference', target: { shotId: r.shotId }, path: source('a.wav', wav()) });
    expect(a.ok ? 'ok' : a.error.message).toBe('an audio import must target the editor');
    const b = await r.call('media.import', { kind: 'audio', role: 'take', target: { cardId: r.cardId }, path: source('b.wav', wav()) });
    expect(b.ok ? 'ok' : b.error.code).toBe('invalid_request');
    const c = await r.call('media.import', { kind: 'image', role: 'reference', target: { editor: true }, path: source('c.mp3', Buffer.from('x')) });
    expect(c.ok ? 'ok' : c.error.code).toBe('invalid_request');
    expect(rows(r, 'SELECT COUNT(*) AS n FROM asset')[0]).toEqual(before);
  });

  it('an undecodable or duration-less audio file leaves no row and no file', async () => {
    const r = await boot();
    r.probe.fn = () => Promise.resolve({});
    const res = await r.call('media.import', { kind: 'audio', role: 'reference', target: { editor: true }, path: source('bad.wav', Buffer.from('junk')) });
    expect(res.ok ? 'ok' : res.error.message).toBe('The file could not be decoded');
    expect(rows(r, 'SELECT id FROM asset')).toEqual([]);
    expect(filesUnder(r.open.root).filter((f) => /\.(wav|part)$/.test(f))).toEqual([]);
  });

  it('refuses a look reference that is a video or for an unknown look, writing nothing', async () => {
    const r = await boot();
    r.probe.fn = () => Promise.resolve({ width: 64, height: 64 });
    const before = rows(r, 'SELECT COUNT(*) AS n FROM asset')[0];
    const res = await r.call('media.import', { kind: 'image', role: 'reference', target: { lookId: ulid() }, path: source('x.png', Buffer.from('x')) });
    expect(res.ok ? 'ok' : res.error.code).toBe('invalid_request');
    const c = await r.ok<{ lookId: string }>('subject.create', { kind: 'prop', name: 'Key' });
    const tk = await r.call('media.import', { kind: 'image', role: 'take', target: { lookId: c.lookId }, path: source('y.png', Buffer.from('y')) });
    expect(tk.ok ? 'ok' : tk.error.code).toBe('invalid_request');
    expect(rows(r, 'SELECT COUNT(*) AS n FROM asset')[0]).toEqual(before);
  });

  it('sheet.generate refuses look references over the model limit before any take is made', async () => {
    const r = await boot();
    r.probe.fn = () => Promise.resolve({ width: 64, height: 64 });
    const c = await r.ok<{ lookId: string }>('subject.create', { kind: 'prop', name: 'Key' });
    for (let i = 0; i < 11; i++) await r.ok('media.import', { kind: 'image', role: 'reference', target: { lookId: c.lookId }, path: source(`r${i}.png`, Buffer.from(`r${i}`)) });
    const res = await r.call('sheet.generate', { lookId: c.lookId, modelId: 'seedream-5.5' });
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toMatchObject({ code: 'invalid_request', message: 'Seedream 5.5 accepts at most 10 reference images.' });
    expect(rows(r, 'SELECT COUNT(*) AS n FROM take')[0]).toEqual({ n: 0 });
  });

  it('rejects a look target and a mismatched role/target', async () => {
    const r = await boot();
    const path = source('a.mov', Buffer.from('x'));
    for (const p of [
      { kind: 'image', role: 'reference', target: { lookId: 'L' }, path },
      { kind: 'image', role: 'reference', target: { cardId: r.cardId }, path },
      { kind: 'video', role: 'take', target: { shotId: r.shotId }, path },
    ]) {
      const res = await r.call('media.import', p);
      expect(res.ok ? 'ok' : res.error.code).toBe('invalid_request');
    }
  });
});

const exe = process.platform === 'win32' ? '.exe' : '';
const bundleDir = process.env.KINE_FFMPEG_DIR ? join(process.env.KINE_FFMPEG_DIR, 'bin') : '';
const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const ffmpegPath = bundleDir && works(join(bundleDir, `ffmpeg${exe}`)) ? join(bundleDir, `ffmpeg${exe}`) : works('ffmpeg') ? 'ffmpeg' : '';
const ffprobePath = bundleDir && ffmpegPath.startsWith(bundleDir) ? join(bundleDir, `ffprobe${exe}`) : 'ffprobe';

describe.skipIf(ffmpegPath === '')('media.import (real ffmpeg)', () => {
  it('a lavfi ProRes MOV becomes a ready take with model_id null', async () => {
    const r = await boot();
    const mov = join(dir, 'src', 'pro.mov');
    mkdirSync(join(dir, 'src'), { recursive: true });
    expect(spawnSync(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=1', '-c:v', 'prores_ks', '-profile:v', '2', mov]).status).toBe(0);
    const process_ = { spawn: async (file: string, args: string[]) => { const x = spawnSync(file, args, { encoding: 'utf8' }); return { code: x.status, signal: null, stdout: x.stdout, stderr: x.stderr }; } };
    const runner = new FfmpegRunner({ process: process_ as never, ffmpegPath, ffprobePath, platform: 'linux' });
    r.probe.fn = downloadProbe(runner);
    const out = await r.ok<{ assetId: string; takeId: string }>('media.import', { kind: 'video', role: 'take', target: { cardId: r.cardId }, path: mov });
    expect(rows(r, 'SELECT model_id, status FROM take WHERE id = ?', out.takeId)[0]).toEqual({ model_id: null, status: 'ready' });
    expect(existsSync(join(r.open.root, rows(r, 'SELECT rel_path FROM asset WHERE id = ?', out.assetId)[0]!.rel_path as string))).toBe(true);
  });
});
