// look.setCrops (V14-T03; 05 §7).
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { ffmpegBinaries } from '../../media/ffmpeg';
import { wavOf } from '../../media/__fixtures__/wav';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
let fakeSec = 4;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-voice-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
}

async function boot(name = 'Voice'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  // A fake ffmpeg: writes a WAV of `fakeSec` seconds to the last argument; `fakeSec` is set per test.
  const spawn = async (_f: string, args: string[]) => {
    writeFileSync(args[args.length - 1]!, wavOf(fakeSec));
    return { code: 0, signal: null, stdout: '', stderr: '' };
  };
  const host = { process: { spawn }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const bins = ffmpegBinaries(dir, process.platform, process.arch);
  mkdirSync(dirname(bins.ffmpeg), { recursive: true });
  writeFileSync(bins.ffmpeg, '');
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = (await call('command', 'project.create', { name }, 'app') as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  return {
    projectId: created.id,
    open,
    call: (type, payload) => call('command', type, payload, stream),
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}



const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const mp3 = join(tmpdir(), 'kine-voice-in.mp3');
const sheet = (r: Rig, lookId: string) => {
  r.open.db.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('A1','image','sheet','sheets/a.png','ready','generated',1)").run();
  r.open.db.sqlite.prepare("UPDATE look SET locked_sheet_asset_id = 'A1', locked_at = 1 WHERE id = ?").run(lookId);
};
void sheet;

describe('look.setVoiceRef', () => {
  it('stores an MP3 as voice_ref_v01.wav, a second as v02, and points the look at the newest', async () => {
    const r = await boot();
    writeFileSync(mp3, 'x');
    const c = await r.ok<{ lookId: string }>('subject.create', { kind: 'character', name: 'Ana' });
    fakeSec = 4;
    const one = await r.ok<{ assetId: string; durationSec: number }>('look.setVoiceRef', { lookId: c.lookId, path: mp3 });
    expect(one.durationSec).toBeCloseTo(4, 3);
    const two = await r.ok<{ assetId: string }>('look.setVoiceRef', { lookId: c.lookId, recordingBase64: Buffer.from('webm').toString('base64') });
    const paths = rows(r, "SELECT id, rel_path, kind, duration_ms FROM asset WHERE role = 'voice_ref' ORDER BY rel_path");
    expect(paths.map((p) => p['rel_path'])).toEqual([expect.stringMatching(/^sheets\/characters\/ana\/[^/]+\/voice_ref_v01\.wav$/), expect.stringMatching(/voice_ref_v02\.wav$/)]);
    expect(paths[0]).toMatchObject({ kind: 'audio', duration_ms: 4000 });
    expect(rows(r, 'SELECT voice_ref_asset_id AS v FROM look WHERE id = ?', c.lookId)[0]!['v']).toBe(two.assetId);
    expect(existsSync(join(r.open.root, paths[0]!['rel_path'] as string))).toBe(true);
    expect(rows(r, "SELECT 1 FROM event WHERE type = 'look.upserted' AND payload_json LIKE '%voice_ref_asset_id%'").length).toBeGreaterThan(0);
    expect(one.assetId).not.toBe(two.assetId);
  });

  it('refuses 1 s and 16+ s clips and a non-character look, with no asset row', async () => {
    const r = await boot();
    writeFileSync(mp3, 'x');
    const c = await r.ok<{ lookId: string }>('subject.create', { kind: 'character', name: 'Ana' });
    for (const sec of [1, 16]) {
      fakeSec = sec;
      const res = await r.call('look.setVoiceRef', { lookId: c.lookId, path: mp3 });
      expect(res.ok).toBe(false);
    }
    expect((await r.call('look.setVoiceRef', { lookId: c.lookId, path: '/tmp/x.ogg' })).ok).toBe(false);
    const p = await r.ok<{ lookId: string }>('subject.create', { kind: 'prop', name: 'Cup' });
    fakeSec = 4;
    expect((await r.call('look.setVoiceRef', { lookId: p.lookId, path: mp3 })).ok).toBe(false);
    expect(rows(r, "SELECT 1 FROM asset WHERE role = 'voice_ref'")).toHaveLength(0);
  });

  it('marks the shots using the look needs_review (V4-T06)', async () => {
    const r = await boot();
    writeFileSync(mp3, 'x');
    fakeSec = 4;
    const c = await r.ok<{ lookId: string; subjectId: string }>('subject.create', { kind: 'character', name: 'Ana' });
    const sql = r.open.db.sqlite;
    sql.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
    sql.exec("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('sh','sc','a0','SH01',5,'{}')");
    sql.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run('sh', c.subjectId, c.lookId);
    sql.prepare("INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES (?,?,'shot','sh','shot','confirmed',1)").run(ulid(), r.projectId);
    await r.ok('look.setVoiceRef', { lookId: c.lookId, path: mp3 });
    expect(rows(r, "SELECT status, reason FROM stage_record WHERE subject_id = 'sh'")[0]).toEqual({ status: 'needs_review', reason: 'invalidated' });
    expect(rows(r, "SELECT 1 FROM event WHERE type = 'stage.updated'")).toHaveLength(1);
  });
});
