// sheet.revise (S19-T03, DL-98 (3)): a delta prompt from the source take, a new take with parent_take_id, nothing overwritten.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { createFakeBackend } from '../../llm/backends/fake';
import { createStepRunner } from '../../llm/runner';
import { discoverSteps } from '../../llm/steps/registry';
import recorded from '../../llm/steps/__fixtures__/sheet-write-prompt-revise.json';
import { listStages, upsertStage } from '../../stages/repo';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';

const T1 = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-revise-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script: [{ kind: 'ok', output: recorded }, { kind: 'ok', output: recorded }] });
  let projects!: ProjectService;
  let catalog!: { get(id: string): { capabilities: { refs: { images: number } } } };
  const probe = defineModule({ id: 'probe', dependsOn: ['project', 'catalog'], init: (c) => void ((projects = c.get('projects')), (catalog = c.get('catalog') as unknown as typeof catalog)) });
  const runnerModule = defineModule({
    id: 'llm-runner',
    dependsOn: ['project'],
    init(ctx) {
      const runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
      runner.attach(ctx.get('projects'));
      ctx.provide('llmRunner', runner);
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe, runnerModule],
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
  const stream = `project:${created.id}`;
  const subj = ((await call('subject.create', { kind: 'character', name: 'Ali' }, stream)) as Extract<Result, { ok: true }>).data as { lookId: string; cardId: string };
  const sql = open.db.sqlite;
  sql.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES ('a1','image','sheet','sheets/characters/ali/variant-1/sheet_v01.png','ready','generated','image/png',1)").run();
  sql
    .prepare("INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, output_asset_id, created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZZ1',?,1,0,'standard','seedream-5.5','byteplus',?, 'ready','a1',1)")
    .run(subj.cardId, JSON.stringify({ relPath: 'sheets/characters/ali/variant-1/sheet_v01.png' }));
  sql.prepare("UPDATE card SET current_take_id = '01JZZZZZZZZZZZZZZZZZZZZZZ1', take_count = 1 WHERE id = ?").run(subj.cardId);
  return { call: (t: string, p: unknown) => call(t, p, stream), open, sent, subjectId: (subj as unknown as { subjectId: string }).subjectId, sql, backend, catalog, lookId: subj.lookId, cardId: subj.cardId };
}

describe('sheet.revise', () => {
  it('writes a delta prompt with v01 attached first, then a v02 take with parent v01; v01 is untouched', async () => {
    const r = await boot();
    const res = await r.call('sheet.revise', { lookId: r.lookId, fromTakeId: T1, instruction: 'add a side profile', mode: 'revise' });
    expect(res.ok).toBe(true);
    const req = r.backend.calls[0]!.req!;
    expect(req.attachments[0]).toMatchObject({ relPath: 'sheets/characters/ali/variant-1/sheet_v01.png' });
    expect(req.user).toContain('Instruction: add a side profile');
    expect(req.user).toContain('Mode: revise');
    const takes = r.sql.prepare('SELECT * FROM take ORDER BY number').all() as Record<string, unknown>[];
    expect(takes).toHaveLength(2);
    expect(takes[1]).toMatchObject({ card_id: r.cardId, number: 2, parent_take_id: T1, model_id: 'seedream-5.5', status: 'waiting' });
    expect(res.ok && res.data).toEqual({ takeId: takes[1]!['id'] });
    const body = JSON.parse(takes[1]!['request_json'] as string);
    expect(body.prompt).toBe(recorded.prompt);
    expect(body.relPath).toBe('sheets/characters/ali/variant-1/sheet_v02.png');
    expect(body.references).toEqual([{ relPath: 'sheets/characters/ali/variant-1/sheet_v01.png', mime: 'image/png' }]);
    // nothing overwritten
    expect(takes[0]).toMatchObject({ id: T1, status: 'ready', output_asset_id: 'a1' });
    expect(r.sql.prepare("SELECT rel_path FROM asset WHERE id = 'a1'").get()).toEqual({ rel_path: 'sheets/characters/ali/variant-1/sheet_v01.png' });
  });

  it('refuses a model that cannot take a reference image, and creates nothing', async () => {
    const r = await boot();
    const m = r.catalog.get('seedream-5.5');
    const was = m.capabilities.refs.images;
    m.capabilities.refs.images = 0;
    try {
      const res = await r.call('sheet.revise', { lookId: r.lookId, fromTakeId: T1, instruction: 'x', mode: 'revise', modelId: 'seedream-5.5' });
      expect(res.ok).toBe(false);
      expect(!res.ok && res.error.code).toBe('invalid_request');
      expect(!res.ok && res.error.message).toMatch(/cannot use a reference image/);
    } finally {
      m.capabilities.refs.images = was;
    }
    expect(r.sql.prepare('SELECT COUNT(*) AS n FROM take').get()).toEqual({ n: 1 });
    expect(r.backend.calls).toHaveLength(0);
  });

  it('refuses a take that is not a finished sheet of the look', async () => {
    const r = await boot();
    const res = await r.call('sheet.revise', { lookId: r.lookId, fromTakeId: ulid(), instruction: 'x', mode: 'revise' });
    expect(!res.ok && res.error.code).toBe('invalid_request');
  });

  it('extend creates one companion card with v01, a second extend adds v02 on it, and the main sheet is unchanged', async () => {
    const r = await boot();
    const before = r.sql.prepare('SELECT * FROM card WHERE id = ?').get(r.cardId);
    const first = await r.call('sheet.revise', { lookId: r.lookId, fromTakeId: T1, instruction: 'turnaround', mode: 'extend' });
    expect(first.ok).toBe(true);
    expect(r.backend.calls[0]!.req!.user).toContain('turnaround of the same subject');
    const second = await r.call('sheet.revise', { lookId: r.lookId, fromTakeId: T1, instruction: 'my own words', mode: 'extend' });
    expect(second.ok).toBe(true);
    const cards = r.sql.prepare("SELECT id, take_count FROM card WHERE kind = 'sheet_companion' AND look_id = ?").all(r.lookId) as { id: string; take_count: number }[];
    expect(cards).toHaveLength(1);
    const takes = r.sql.prepare('SELECT number, parent_take_id, request_json FROM take WHERE card_id = ? ORDER BY number').all(cards[0]!.id) as { number: number; parent_take_id: string; request_json: string }[];
    expect(takes.map((t) => [t.number, t.parent_take_id])).toEqual([[1, T1], [2, T1]]);
    expect(JSON.parse(takes[0]!.request_json).relPath).toBe('sheets/characters/ali/variant-1/sheet_extend_v01.png');
    expect(JSON.parse(takes[1]!.request_json).relPath).toBe('sheets/characters/ali/variant-1/sheet_extend_v02.png');
    expect(JSON.parse(takes[0]!.request_json).references).toEqual([{ relPath: 'sheets/characters/ali/variant-1/sheet_v01.png', mime: 'image/png' }]);
    expect(r.sql.prepare('SELECT * FROM card WHERE id = ?').get(r.cardId)).toEqual(before);
    expect(r.sql.prepare('SELECT COUNT(*) AS n FROM take WHERE card_id = ?').get(r.cardId)).toEqual({ n: 1 });
  });

  it('extend emits the full card.upserted for the new companion card, and deleting the look soft-deletes it and says so', async () => {
    const r = await boot();
    await r.call('sheet.revise', { lookId: r.lookId, fromTakeId: T1, instruction: 'poses', mode: 'extend' });
    const comp = r.sql.prepare("SELECT id, node_id FROM card WHERE kind = 'sheet_companion'").get() as { id: string; node_id: string };
    const ev = (id: string) => r.sql.prepare("SELECT payload_json FROM event WHERE type = 'card.upserted' AND entity_id = ? ORDER BY seq").all(id) as { payload_json: string }[];
    expect(JSON.parse(ev(comp.id)[0]!.payload_json)).toMatchObject({ node_id: comp.node_id, kind: 'sheet_companion', look_id: r.lookId, shot_id: null, take_count: 0 });
    const other = (await r.call('look.create', { subjectId: r.subjectId, name: 'Second' })) as Extract<Result, { ok: true }>;
    expect(other.ok).toBe(true);
    const had = ev(comp.id).length;
    const del = await r.call('look.delete', { lookId: r.lookId });
    expect(del.ok).toBe(true);
    expect(r.sql.prepare('SELECT deleted_at FROM card WHERE id = ?').get(comp.id)).not.toEqual({ deleted_at: null });
    expect(ev(comp.id).length).toBeGreaterThan(had);
  });

  it('edit by prompt (V4-T04): no fromTakeId revises from the locked take, keeps the lock, and an unlocked look says not_locked:', async () => {
    const r = await boot();
    const none = await r.call('sheet.revise', { lookId: r.lookId, instruction: 'shorter hair', mode: 'revise' });
    expect(!none.ok && none.error.code).toBe('invalid_request');
    expect(!none.ok && none.error.message).toMatch(/^not_locked:/);
    expect(r.backend.calls).toHaveLength(0);
    r.sql.prepare("UPDATE look SET locked_sheet_asset_id = 'a1', locked_at = 1 WHERE id = ?").run(r.lookId);
    const res = await r.call('sheet.revise', { lookId: r.lookId, instruction: 'shorter hair', mode: 'revise' });
    expect(res.ok).toBe(true);
    const req = r.backend.calls[0]!.req!;
    expect(req.attachments[0]).toMatchObject({ relPath: 'sheets/characters/ali/variant-1/sheet_v01.png' });
    expect(req.user).toContain('Instruction: shorter hair');
    expect(req.user).toContain('Ali');
    const takes = r.sql.prepare('SELECT * FROM take WHERE card_id = ? ORDER BY number').all(r.cardId) as Record<string, unknown>[];
    expect(takes).toHaveLength(2);
    expect(takes[1]).toMatchObject({ number: 2, parent_take_id: T1 });
    expect(r.sql.prepare('SELECT locked_sheet_asset_id AS a FROM look WHERE id = ?').get(r.lookId)).toEqual({ a: 'a1' });
  });

  it('edit by prompt leaves stages alone; relocking to the new take (confirm) marks the using shots needs_review', async () => {
    const r = await boot();
    const SH = ulid();
    const pid = r.open.id;
    const sql = r.sql;
    sql.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
    sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,'sc','a0','SH01',5,'{}')").run(SH);
    const subjectId = (sql.prepare('SELECT subject_id AS s FROM look WHERE id = ?').get(r.lookId) as { s: string }).s;
    sql.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run(SH, subjectId, r.lookId);
    upsertStage(r.open.db.orm, { projectId: pid, subjectType: 'shot', subjectId: SH, stage: 'shot', status: 'confirmed', now: 1 });
    sql.prepare("UPDATE look SET locked_sheet_asset_id = 'a1', locked_at = 1 WHERE id = ?").run(r.lookId);
    const stages = () => JSON.stringify(listStages(r.open.db.orm, pid));
    const before = stages();
    const res = await r.call('sheet.revise', { lookId: r.lookId, instruction: 'add a scar', mode: 'revise' });
    expect(res.ok).toBe(true);
    expect(stages()).toBe(before);
    const newTake = (res as Extract<Result, { ok: true }>).data as { takeId: string };
    sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('a2','image','sheet','sheets/characters/ali/variant-1/sheet_v02.png','ready','generated','image/png',1)").run();
    sql.prepare("UPDATE take SET status = 'ready', output_asset_id = 'a2' WHERE id = ?").run(newTake.takeId);
    const refused = await r.call('look.lock', { action: 'lock', lookId: r.lookId, takeId: newTake.takeId });
    expect(!refused.ok && refused.error.code).toBe('locked');
    const ok = await r.call('look.lock', { action: 'lock', lookId: r.lookId, takeId: newTake.takeId, confirm: true });
    expect(ok.ok).toBe(true);
    expect(listStages(r.open.db.orm, pid).find((x) => x.subjectId === SH)?.status).toBe('needs_review');
  });
});
