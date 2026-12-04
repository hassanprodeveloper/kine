// take.runQc (V9-T03): media service stubbed; stores the QC report, keeps an existing review, refuses non-video takes.
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import type { QcMeasured } from '../../qc/checks';
import { discoverCommands } from '../registry';

const TI = '01JZZZZZZZZZZZZZZZZZZZZZ11';
const TV = '01JZZZZZZZZZZZZZZZZZZZZZ12';
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-qc-cmd-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot(available = true, sheets = false) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const ran: string[] = [];
  const sheetCalls: number[][] = [];
  const measured: QcMeasured = { durationMs: 5000, hasAudio: true, black: [{ startMs: 2400, durationMs: 800 }], silences: [], integratedLufs: -16 };
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const mediaStub = defineModule({
    id: 'media',
    init(ctx) {
      ctx.provide('media', {
        status: () => (available ? { available: true } : { available: false, reason: 'x' }),
        enqueueTake: () => undefined,
        enqueueProbe: () => undefined,
        idle: async () => undefined,
        sampleFrames: async () => ({ reused: false, frames: [] }),
        ...(sheets ? { async writeReviewSheets(a: { dirAbs: string; momentsMs: readonly number[] }) {
          mkdirSync(a.dirAbs, { recursive: true });
          const contactSheet = join(a.dirAbs, 'contact.jpg');
          const strips = a.momentsMs.map((_, i) => join(a.dirAbs, `strip_${String(i + 1).padStart(2, '0')}.jpg`));
          for (const f of [contactSheet, ...strips]) writeFileSync(f, 'x');
          sheetCalls.push([...a.momentsMs]);
          return { contactSheet, strips };
        } } : {}),
        async runQc(a) {
          ran.push(a.videoAbs);
          return measured;
        },
      });
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe, mediaStub],
  });
  engines.push(engine);
  const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 500; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('project.create', { name: 'R' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open: OpenProject = projects.current(created.id)!;
  const sql = open.db.sqlite;
  sql.exec(`
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_roof');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}');
    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('cv','n1','shot_video','sh1');
    INSERT INTO card (id,node_id,kind) VALUES ('ci','n1','studio');
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('ai','image','take','studio/a.png','ready','generated','image/png',1);
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES ('av','video','take','scenes/S012_roof/SH03/takes/t.mp4','ready','generated','video/mp4',5000,1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('${TI}','ci',1,'standard','img','{}','ready','ai',1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('${TV}','cv',1,'standard','seedance-2.5','{}','ready','av',1);
  `);
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), sql, ran, sheetCalls, root: open.root, open };
}
const count = (sql: { prepare(s: string): { get(): unknown } }, t: string): number => (sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

describe('take.runQc', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('take.runQc')?.stream).toBe('project');
  });

  it('stores the report and keeps an existing review; no issue, job or attempt rows', async () => {
    const r = await boot();
    const review = { scores: { identity: 4, action: 4, camera: 4, look: 4, technical: 4 }, pass: true, summary: 's', issueIds: [], runId: 'r', reviewedAt: 1 };
    r.sql.prepare('UPDATE take SET review_json = ? WHERE id = ?').run(JSON.stringify({ review, qc: null, fixRound: null }), TV);
    const upserted: string[] = [];
    r.open.events.on('take.upserted', (e) => void upserted.push(e.entityId));
    const before = ['issue', 'job', 'attempt', 'take'].map((t) => count(r.sql, t));
    const res = await r.call('take.runQc', { takeId: TV });
    expect(res.ok).toBe(true);
    const data = (res as Extract<Result, { ok: true }>).data as { takeId: string; findings: { check: string; message: string; atMs: number }[] };
    expect(data.findings.map((f) => f.check)).toEqual(['black_frames']);
    expect(data.findings[0]).toMatchObject({ message: 'Black for 0.8 s at 2.4 s', atMs: 2400 });
    expect(r.ran).toEqual([join(r.root, 'scenes/S012_roof/SH03/takes/t.mp4')]);
    const rec = JSON.parse((r.sql.prepare('SELECT review_json AS j FROM take WHERE id = ?').get(TV) as { j: string }).j) as { review: unknown; qc: { findings: unknown[]; measured: unknown; contactSheet: null; strips: unknown[]; ranAt: number } };
    expect(rec.review).toEqual(review);
    expect(rec.qc).toMatchObject({ findings: data.findings, measured: { durationMs: 5000, hasAudio: true, integratedLufs: -16 }, contactSheet: null, strips: [] });
    expect(['issue', 'job', 'attempt', 'take'].map((t) => count(r.sql, t))).toEqual(before);
    expect(upserted).toEqual([TV]);
  });

  it('refuses an image take, a take without output, an unknown take and a missing ffmpeg, running nothing', async () => {
    const r = await boot();
    r.sql.exec("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ13','cv',2,'standard','seedance-2.5','{}','failed',NULL,1)");
    expect(JSON.stringify(await r.call('take.runQc', { takeId: TI }))).toContain('not_reviewable:');
    expect(JSON.stringify(await r.call('take.runQc', { takeId: '01JZZZZZZZZZZZZZZZZZZZZZ13' }))).toContain('not_reviewable:');
    expect(JSON.stringify(await r.call('take.runQc', { takeId: '01JZZZZZZZZZZZZZZZZZZZZZZ9' }))).toContain('unknown take');
    expect(r.ran).toEqual([]);
    const off = await boot(false);
    expect(JSON.stringify(await off.call('take.runQc', { takeId: TV }))).toContain('ffmpeg');
    expect(off.ran).toEqual([]);
  });

  it('writes the contact sheet and strips as ready frame_sample assets, and a second run adds no asset row', async () => {
    const r = await boot(true, true);
    expect((await r.call('take.runQc', { takeId: TV })).ok).toBe(true);
    const rec = () => (JSON.parse((r.sql.prepare('SELECT review_json AS j FROM take WHERE id = ?').get(TV) as { j: string }).j) as { qc: { contactSheet: { assetId: string; relPath: string }; strips: { assetId: string; relPath: string }[] } }).qc;
    const dir = 'scenes/S012_roof/SH03/review/' + TV;
    const q = rec();
    expect(q.contactSheet.relPath).toBe(`${dir}/contact.jpg`);
    expect(q.strips.map((x) => x.relPath)).toEqual([`${dir}/strip_01.jpg`]);
    expect(r.sheetCalls).toEqual([[2400]]);
    expect(existsSync(join(r.root, q.contactSheet.relPath))).toBe(true);
    const rows = r.sql.prepare("SELECT role, state, origin, parent_asset_id AS p, mime FROM asset WHERE role = 'frame_sample'").all() as { role: string; state: string; origin: string; p: string; mime: string }[];
    expect(rows).toHaveLength(2);
    expect(rows.every((x) => x.state === 'ready' && x.origin === 'derived' && x.p === 'av' && x.mime === 'image/jpeg')).toBe(true);
    const n = count(r.sql, 'asset');
    await r.call('take.runQc', { takeId: TV });
    expect(count(r.sql, 'asset')).toBe(n);
    expect(rec().contactSheet.assetId).toBe(q.contactSheet.assetId);
  });
});
