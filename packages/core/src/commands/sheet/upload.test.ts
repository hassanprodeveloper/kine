// sheet.upload (Task 2.07): the engine asks the host for a file, re-checks it and imports it as a ready take (Q-2-51).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject } from '../../project/service';
import type { ProbeInfo } from '../../storage/download';
import downloaderModule from '../../storage/downloader.module';
import { discoverCommands } from '../registry';
import { discoverQueries } from '../../queries/registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-upload-'))));
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake png body, 1x1', 'utf8')]);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('fake jpeg body', 'utf8')]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x10, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.from('body')]);
/** A real-looking PNG header: signature, IHDR length+type, 2048 x 1024. */
const PNG_2048 = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), Buffer.from('IHDR'), Buffer.from([0, 0, 8, 0, 0, 0, 4, 0, 8, 2, 0, 0, 0])]);
const JPG_300 = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 17, 8, 0x00, 0xc8, 0x01, 0x2c, 3])]);
const sha = (b: Buffer): string => createHash('sha256').update(b).digest('hex');

interface Rig {
  projectId: string;
  open: OpenProject;
  rpcCalls: { method: string; params: unknown }[];
  enqueued: string[];
  /** What the host dialog answers next. */
  pick: { path: string | null };
  probe: { fn: ((file: string) => Promise<ProbeInfo | void>) | undefined };
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
}

async function boot(testMode = false): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const rig = { rpcCalls: [], enqueued: [], pick: { path: null }, probe: { fn: undefined } } as unknown as Rig;
  let projects!: import('../../project/service').ProjectService;
  const fakes = defineModule({
    id: 'fakes',
    dependsOn: ['project', 'downloader'],
    init: (c) => {
      projects = c.get('projects');
      c.provide('hostRpc', {
        call: (method: string, params: unknown) => {
          rig.rpcCalls.push({ method, params });
          return Promise.resolve({ path: rig.pick.path });
        },
        handle: () => undefined,
        close: () => undefined,
      } as never);
      c.provide('media', { status: () => ({ available: false, reason: 'test' }), enqueueTake: () => undefined, enqueueProbe: (p: string, a: string) => void rig.enqueued.push(`${p}:${a}`), idle: async () => undefined });
      c.get('downloader').setProbe((f) => (rig.probe.fn ? rig.probe.fn(f) : Promise.resolve()));
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode },
    modules: [appDbModule, catalogModule, projectModule, downloaderModule, fakes],
  });
  engines.push(engine);
  const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: type === 'sheet.probeUpload' ? 'query' : 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 200; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('project.create', { name: 'Up' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  rig.projectId = created.id;
  rig.open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  rig.call = (type, payload) => call(type, payload, stream);
  rig.ok = async <T>(type: string, payload: unknown) => {
    const r = await call(type, payload, stream);
    if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
    return r.data as T;
  };
  return rig;
}

const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);
interface Created { subjectId: string; lookId: string; cardId: string }
const prop = (r: Rig, name = 'Lamp') => r.ok<Created>('subject.create', { kind: 'prop', name });
const source = (name: string, bytes: Buffer): string => {
  mkdirSync(join(dir, 'src'), { recursive: true });
  const p = join(dir, 'src', name);
  writeFileSync(p, bytes);
  return p;
};
const tmpLeft = (r: Rig): string[] => (existsSync(join(r.open.root, 'tmp')) ? readdirSync(join(r.open.root, 'tmp')) : []);

describe('sheet.upload', () => {
  const up = (r: Rig, c: Created, path: string, name = 'Suit') => r.call('sheet.upload', { subjectId: c.subjectId, name, path });

  it('is registered on the project stream with schemas', () => {
    expect(discoverCommands().get('sheet.upload')?.stream).toBe('project');
    expect(commandSchemas['sheet.upload']).toBeDefined();
  });

  it('never opens the host dialog: the path comes with the command', async () => {
    const r = await boot();
    const c = await prop(r);
    await up(r, c, source('a.png', PNG));
    expect(r.rpcCalls).toEqual([]);
  });

  it('copies a png into a new named variant: look + card + asset + take, no attempt, no job', async () => {
    const r = await boot();
    const c = await prop(r);
    const src = source('lamp.PNG', PNG);
    r.probe.fn = async () => ({ width: 640, height: 360, codec: 'png' });
    const res = await r.ok<{ lookId: string; cardId: string; takeId: string }>('sheet.upload', { subjectId: c.subjectId, name: 'Suit', path: src });
    expect(res.lookId).not.toBe(c.lookId);
    expect(rows(r, 'SELECT name, slug, subject_id FROM look WHERE id = ?', res.lookId)).toEqual([{ name: 'Suit', slug: 'suit', subject_id: c.subjectId }]);
    expect(rows(r, "SELECT look_id FROM card WHERE id = ? AND kind = 'sheet'", res.cardId)).toEqual([{ look_id: res.lookId }]);
    const rel = 'sheets/props/lamp/suit/sheet_v01.png';
    expect(sha(readFileSync(join(r.open.root, rel)))).toBe(sha(PNG));
    const asset = rows(r, 'SELECT * FROM asset')[0]!;
    expect(asset).toMatchObject({ kind: 'image', role: 'sheet', origin: 'imported', state: 'ready', rel_path: rel, mime: 'image/png', sha256: sha(PNG), size_bytes: PNG.length, width: 640, height: 360 });
    expect(rows(r, 'SELECT * FROM take')[0]).toMatchObject({ id: res.takeId, card_id: res.cardId, number: 1, status: 'ready', output_asset_id: asset['id'] });
    expect(rows(r, 'SELECT * FROM attempt')).toEqual([]);
    expect(rows(r, 'SELECT * FROM job')).toEqual([]);
    expect(rows(r, 'SELECT current_take_id, take_count FROM card WHERE id = ?', res.cardId)[0]).toEqual({ current_take_id: res.takeId, take_count: 1 });
    expect(r.enqueued).toEqual([`${r.projectId}:${asset['id'] as string}`]);
    expect(tmpLeft(r)).toEqual([]);
  });

  it('reads the size from the header when no probe exists', async () => {
    const r = await boot();
    const c = await prop(r);
    await r.ok('sheet.upload', { subjectId: c.subjectId, name: 'Wide', path: source('w.png', PNG_2048) });
    expect(rows(r, 'SELECT width, height FROM asset')[0]).toEqual({ width: 2048, height: 1024 });
  });

  it('stores jpeg as jpg; two uploads make two variants', async () => {
    const r = await boot();
    const c = await prop(r);
    await r.ok('sheet.upload', { subjectId: c.subjectId, name: 'A', path: source('a.jpeg', JPG) });
    await r.ok('sheet.upload', { subjectId: c.subjectId, name: 'B', path: source('b.jpg', JPG) });
    expect(rows(r, 'SELECT rel_path, mime FROM asset ORDER BY rel_path')).toEqual([
      { rel_path: 'sheets/props/lamp/a/sheet_v01.jpg', mime: 'image/jpeg' },
      { rel_path: 'sheets/props/lamp/b/sheet_v01.jpg', mime: 'image/jpeg' },
    ]);
  });

  it('refuses webp, other extensions and a renamed non-image with the G9 message; nothing is left behind', async () => {
    const r = await boot();
    const c = await prop(r);
    const messages: string[] = [];
    for (const [name, bytes] of [['x.webp', WEBP], ['x.gif', PNG], ['noext', PNG], ['fake.png', Buffer.from('not an image at all')], ['webp-as.png', WEBP], ['jpg-as.png', JPG]] as const) {
      const res = await up(r, c, source(name, bytes));
      expect(code(res)).toBe('invalid_request');
      messages.push(!res.ok ? res.error.message : '');
    }
    expect(new Set(messages)).toEqual(new Set(['Only PNG and JPG images can be added as a sheet. Pick a PNG or JPG file.']));
    expect(rows(r, 'SELECT * FROM asset')).toEqual([]);
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
    expect(rows(r, 'SELECT id FROM look WHERE subject_id = ?', c.subjectId)).toHaveLength(1);
    expect(tmpLeft(r)).toEqual([]);
  });

  it('a failing probe leaves no variant, file or temp', async () => {
    const r = await boot();
    const c = await prop(r);
    r.probe.fn = async () => {
      throw new Error('ffprobe rejected the file');
    };
    expect(code(await up(r, c, source('ok-header.png', PNG)))).toBe('invalid_request');
    expect(rows(r, 'SELECT id FROM look')).toHaveLength(1);
    expect(tmpLeft(r)).toEqual([]);
    expect(existsSync(join(r.open.root, 'sheets/props/lamp/suit/sheet_v01.png'))).toBe(false);
    expect(r.enqueued).toEqual([]);
  });

  it('rejects a missing file, a directory and a relative path', async () => {
    const r = await boot();
    const c = await prop(r);
    expect(code(await up(r, c, join(dir, 'src', 'missing.png')))).toBe('invalid_request');
    mkdirSync(join(dir, 'src', 'folder.png'), { recursive: true });
    expect(code(await up(r, c, join(dir, 'src', 'folder.png')))).toBe('invalid_request');
    expect(code(await up(r, c, 'sheet.png'))).toBe('invalid_request');
    expect(rows(r, 'SELECT * FROM asset')).toEqual([]);
  });

  it('never stores the source path: not in the DB, not in events', async () => {
    const r = await boot();
    const c = await prop(r);
    await up(r, c, source('secret-dir-name.png', PNG));
    const dump = JSON.stringify([rows(r, 'SELECT * FROM asset'), rows(r, 'SELECT * FROM take'), rows(r, 'SELECT * FROM event')]);
    expect(dump).not.toContain(dir);
    expect(dump).not.toContain('secret-dir-name');
  });

  it('copies a symlink source by content', async () => {
    const r = await boot();
    const c = await prop(r);
    const real = source('real.png', PNG);
    const link = join(dir, 'src', 'link.png');
    symlinkSync(real, link);
    await r.ok('sheet.upload', { subjectId: c.subjectId, name: 'Linked', path: link });
    expect(sha(readFileSync(join(r.open.root, 'sheets/props/lamp/linked/sheet_v01.png')))).toBe(sha(PNG));
  });

  it('an unknown subject is invalid_request', async () => {
    const r = await boot();
    expect(code(await r.call('sheet.upload', { subjectId: ulid(), name: 'X', path: source('x.png', PNG) }))).toBe('invalid_request');
  });
});

describe('sheet.probeUpload', () => {
  const probe = (r: Rig, payload: unknown) => r.ok<{ path: string | null; width: number | null; height: number | null; ok: boolean }>('sheet.probeUpload', payload);

  it('is registered', () => {
    expect(discoverQueries().get('sheet.probeUpload')?.stream).toBe('project');
  });

  it('without a path asks the host for a PNG/JPG file; cancel answers path null', async () => {
    const r = await boot();
    r.pick.path = null;
    expect(await probe(r, {})).toEqual({ path: null, width: null, height: null, ok: false });
    expect(r.rpcCalls).toEqual([{ method: 'dialog.openFile', params: { filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }] } }]);
  });

  it('returns the picked path with its size', async () => {
    const r = await boot();
    const p = source('s.png', PNG_2048);
    r.pick.path = p;
    expect(await probe(r, {})).toEqual({ path: p, width: 2048, height: 1024, ok: true });
    expect(await probe(r, { path: source('j.jpg', JPG_300) })).toMatchObject({ width: 300, height: 200, ok: true });
  });

  it('flags webp, a renamed non-image and a missing file as not ok', async () => {
    const r = await boot();
    for (const p of [source('w.webp', WEBP), source('n.png', Buffer.from('text')), join(dir, 'nope.png')]) expect(await probe(r, { path: p })).toMatchObject({ ok: false, width: null });
    expect(r.rpcCalls).toEqual([]);
  });
});
