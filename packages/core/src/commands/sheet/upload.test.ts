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
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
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
  it('is registered on the project stream with schemas', () => {
    expect(discoverCommands().get('sheet.upload')?.stream).toBe('project');
    expect(commandSchemas['sheet.upload']).toBeDefined();
  });

  it('asks the host for an image file with dotless extensions', async () => {
    const r = await boot();
    const c = await prop(r);
    await r.call('sheet.upload', { lookId: c.lookId });
    expect(r.rpcCalls).toEqual([{ method: 'dialog.openFile', params: { filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] } }]);
  });

  it('a cancelled dialog creates no rows and no files', async () => {
    const r = await boot();
    const c = await prop(r);
    r.pick.path = null;
    expect(await r.ok('sheet.upload', { lookId: c.lookId })).toEqual({ cancelled: true });
    expect(rows(r, 'SELECT * FROM asset')).toEqual([]);
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
    expect(rows(r, 'SELECT current_take_id, take_count FROM card')[0]).toEqual({ current_take_id: null, take_count: 0 });
    expect(r.enqueued).toEqual([]);
  });

  it('copies a png byte-identically to sheets/props/<s>/<l>/sheet_v01.png and creates asset + take, no attempt, no job', async () => {
    const r = await boot();
    const c = await prop(r);
    r.pick.path = source('lamp.PNG', PNG);
    r.probe.fn = async () => ({ width: 640, height: 360, codec: 'png' });
    const before = rows(r, 'SELECT seq FROM event').length;
    const res = await r.ok<{ cardId: string; takeId: string }>('sheet.upload', { lookId: c.lookId });
    expect(res.cardId).toBe(c.cardId);
    const rel = 'sheets/props/lamp/default/sheet_v01.png';
    expect(sha(readFileSync(join(r.open.root, rel)))).toBe(sha(PNG));
    const asset = rows(r, 'SELECT * FROM asset')[0]!;
    expect(asset).toMatchObject({ kind: 'image', role: 'sheet', origin: 'imported', state: 'ready', rel_path: rel, mime: 'image/png', sha256: sha(PNG), size_bytes: PNG.length, width: 640, height: 360 });
    const take = rows(r, 'SELECT * FROM take')[0]!;
    expect(take).toMatchObject({ id: res.takeId, card_id: c.cardId, number: 1, kind: 'standard', model_id: null, provider: null, status: 'ready', output_asset_id: asset['id'] });
    expect(rows(r, 'SELECT * FROM attempt')).toEqual([]);
    expect(rows(r, 'SELECT * FROM job')).toEqual([]);
    expect(rows(r, 'SELECT current_take_id, take_count FROM card')[0]).toEqual({ current_take_id: res.takeId, take_count: 1 });
    const events = rows(r, 'SELECT type FROM event ORDER BY seq').slice(before).map((e) => e['type']);
    expect(events).toEqual(['asset.updated', 'take.upserted', 'card.upserted']);
    expect(r.enqueued).toEqual([`${r.projectId}:${asset['id'] as string}`]);
    expect(tmpLeft(r)).toEqual([]);
  });

  it('stores jpeg as jpg, accepts webp, and numbers the next version', async () => {
    const r = await boot();
    const c = await prop(r);
    r.pick.path = source('a.jpeg', JPG);
    await r.ok('sheet.upload', { lookId: c.lookId });
    r.pick.path = source('b.webp', WEBP);
    const second = await r.ok<{ takeId: string }>('sheet.upload', { lookId: c.lookId });
    expect(rows(r, 'SELECT rel_path, mime FROM asset ORDER BY rel_path')).toEqual([
      { rel_path: 'sheets/props/lamp/default/sheet_v01.jpg', mime: 'image/jpeg' },
      { rel_path: 'sheets/props/lamp/default/sheet_v02.webp', mime: 'image/webp' },
    ]);
    expect(rows(r, 'SELECT number FROM take ORDER BY number').map((t) => t['number'])).toEqual([1, 2]);
    expect(rows(r, 'SELECT current_take_id, take_count FROM card')[0]).toEqual({ current_take_id: second.takeId, take_count: 2 });
  });

  it('rejects an unsupported extension (invalid_request) before touching the project', async () => {
    const r = await boot();
    const c = await prop(r);
    for (const name of ['x.gif', 'x.png.exe', 'noext']) {
      r.pick.path = source(name, PNG);
      expect(code(await r.call('sheet.upload', { lookId: c.lookId }))).toBe('invalid_request');
    }
    expect(rows(r, 'SELECT * FROM asset')).toEqual([]);
    expect(existsSync(join(r.open.root, 'sheets/props/lamp/default/sheet_v01.png'))).toBe(false);
  });

  it('rejects an undecodable file: bad header, extension/content mismatch, or a failing probe; nothing is left behind', async () => {
    const r = await boot();
    const c = await prop(r);
    r.pick.path = source('bad.png', Buffer.from('not an image at all'));
    expect(code(await r.call('sheet.upload', { lookId: c.lookId }))).toBe('invalid_request');
    r.pick.path = source('jpg-as.png', JPG);
    expect(code(await r.call('sheet.upload', { lookId: c.lookId }))).toBe('invalid_request');
    r.pick.path = source('ok-header.png', PNG);
    r.probe.fn = async () => {
      throw new Error('ffprobe rejected the file');
    };
    expect(code(await r.call('sheet.upload', { lookId: c.lookId }))).toBe('invalid_request');
    expect(rows(r, 'SELECT * FROM asset')).toEqual([]);
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
    expect(tmpLeft(r)).toEqual([]);
    expect(existsSync(join(r.open.root, 'sheets/props/lamp/default/sheet_v01.png'))).toBe(false);
    expect(r.enqueued).toEqual([]);
  });

  it('rejects a missing file and a directory; the next successful upload still gets v01', async () => {
    const r = await boot();
    const c = await prop(r);
    r.pick.path = join(dir, 'src', 'missing.png');
    expect(code(await r.call('sheet.upload', { lookId: c.lookId }))).toBe('invalid_request');
    mkdirSync(join(dir, 'src', 'folder.png'), { recursive: true });
    r.pick.path = join(dir, 'src', 'folder.png');
    expect(code(await r.call('sheet.upload', { lookId: c.lookId }))).toBe('invalid_request');
    r.pick.path = source('ok.png', PNG);
    await r.ok('sheet.upload', { lookId: c.lookId });
    expect(rows(r, 'SELECT rel_path FROM asset')[0]).toEqual({ rel_path: 'sheets/props/lamp/default/sheet_v01.png' });
  });

  it('a relative path from the host is rejected', async () => {
    const r = await boot();
    const c = await prop(r);
    r.pick.path = 'sheet.png';
    expect(code(await r.call('sheet.upload', { lookId: c.lookId }))).toBe('invalid_request');
  });

  it('never stores the source path: not in the DB, not in events', async () => {
    const r = await boot();
    const c = await prop(r);
    const src = source('secret-dir-name.png', PNG);
    r.pick.path = src;
    await r.ok('sheet.upload', { lookId: c.lookId });
    const dump = JSON.stringify([rows(r, 'SELECT * FROM asset'), rows(r, 'SELECT * FROM take'), rows(r, 'SELECT * FROM event')]);
    expect(dump).not.toContain(dir);
    expect(dump).not.toContain('secret-dir-name');
  });

  it('copies a symlink source by content (the target is read, nothing links into the project)', async () => {
    const r = await boot();
    const c = await prop(r);
    const real = source('real.png', PNG);
    const link = join(dir, 'src', 'link.png');
    symlinkSync(real, link);
    r.pick.path = link;
    await r.ok('sheet.upload', { lookId: c.lookId });
    expect(sha(readFileSync(join(r.open.root, 'sheets/props/lamp/default/sheet_v01.png')))).toBe(sha(PNG));
  });

  it('a locked look is rejected with `locked` before the dialog opens (Q-2-19)', async () => {
    const r = await boot();
    const c = await prop(r);
    const assetId = ulid();
    r.open.db.sqlite.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES (?, 'image', 'sheet', 'sheets/props/lamp/default/sheet_v09.png', 'ready', 'generated', 1)").run(assetId);
    r.open.db.sqlite.prepare('UPDATE look SET locked_sheet_asset_id = ?, locked_at = 1 WHERE id = ?').run(assetId, c.lookId);
    r.pick.path = source('x.png', PNG);
    const res = await r.call('sheet.upload', { lookId: c.lookId });
    expect(code(res)).toBe('locked');
    expect(r.rpcCalls).toEqual([]);
  });

  it('a locked look that a shot uses names the shot and suggests a new variant', async () => {
    const r = await boot();
    const c = await prop(r);
    const assetId = ulid();
    const sql = r.open.db.sqlite;
    sql.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES (?, 'image', 'sheet', 'sheets/props/lamp/default/sheet_v09.png', 'ready', 'generated', 1)").run(assetId);
    sql.prepare('UPDATE look SET locked_sheet_asset_id = ?, locked_at = 1 WHERE id = ?').run(assetId, c.lookId);
    sql.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
    sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('sh', 'sc', 'a0', 'SH01', 5, '{}')").run();
    sql.prepare("INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('sh',?,?)").run(c.subjectId, c.lookId);
    const res = await r.call('sheet.upload', { lookId: c.lookId });
    expect(code(res)).toBe('locked');
    expect(!res.ok && res.error.message).toBe('The look is locked and used by 1 shot. Add a new variant to change the sheet.');
    expect(r.rpcCalls).toEqual([]);
  });

  it('an unknown look is invalid_request', async () => {
    const r = await boot();
    expect(code(await r.call('sheet.upload', { lookId: ulid() }))).toBe('invalid_request');
    expect(r.rpcCalls).toEqual([]);
  });

  it('test builds take the file from KINE_TEST_SHEET_UPLOAD_PATH instead of the dialog; other builds ignore it', async () => {
    const t = await boot(true);
    const c = await prop(t);
    vi.stubEnv('KINE_TEST_SHEET_UPLOAD_PATH', source('t.png', PNG));
    await t.ok('sheet.upload', { lookId: c.lookId });
    expect(t.rpcCalls).toEqual([]);
    expect(rows(t, 'SELECT rel_path FROM asset')).toHaveLength(1);
  });

  it('outside test builds the env var is ignored', async () => {
    const r = await boot(false);
    const c = await prop(r);
    vi.stubEnv('KINE_TEST_SHEET_UPLOAD_PATH', source('t.png', PNG));
    r.pick.path = null;
    expect(await r.ok('sheet.upload', { lookId: c.lookId })).toEqual({ cancelled: true });
    expect(r.rpcCalls).toHaveLength(1);
  });
});
