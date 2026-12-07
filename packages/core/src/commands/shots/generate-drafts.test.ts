// shots.generateDrafts (S4-T10): draft takes in script order, only on press, chained waiters skipped (W21, W22, W25, C13).
import { mkdtempSync, rmSync } from 'node:fs';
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
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-gen-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  seed(over?: { modelId?: string | null; settings?: object; prompt?: string | null; duration?: number }): { cardId: string; shotId: string };
}

async function boot(name = 'Gen'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 });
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
    seed(over = {}) {
      const ids = { cardId: ulid(), shotId: ulid() };
      open.tx((tx) => {
        tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
        tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
        tx.sqlite
          .prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(ids.shotId, 's1', 'a', 'SH03', over.duration ?? 5, over.modelId === undefined ? 'seedance-2.5' : over.modelId, JSON.stringify(over.settings ?? {}), '{}', over.prompt === undefined ? 'A fox runs' : over.prompt);
        tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','shot_video',?)").run(ids.cardId, ids.shotId);
      });
      return ids;
    },
  };
}

const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];

/** Scene S1 with SH01..SH03 (SH03 chained to SH02), scene S2 with SH01; cards inserted out of script order. */
function seedNode(r: Rig, over: { generated?: string[] } = {}): { nodeId: string; card: Record<string, string> } {
  const nodeId = ulid();
  const card: Record<string, string> = {};
  r.open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES (?,'shots','scene:a','shot:x','ready','none',1,1)").run(nodeId);
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('sa','a','S001'),('sb','b','S002')").run();
    const defs: [string, string, string, string, number][] = [
      ['S2.SH01', 'sb', 'a', 'SH01', 0],
      ['S1.SH03', 'sa', 'c', 'SH03', 1],
      ['S1.SH02', 'sa', 'b', 'SH02', 0],
      ['S1.SH01', 'sa', 'a', 'SH01', 0],
    ];
    for (const [key, scene, ok, folder, chain] of defs) {
      const shotId = ulid();
      const cardId = ulid();
      card[key] = cardId;
      tx.sqlite
        .prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override,chain_prev) VALUES (?,?,?,?,5,?,?,?,?,?)')
        .run(shotId, scene, ok, folder, 'seedance-2.5', '{}', '{}', 'A fox runs', chain);
      tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id,take_count) VALUES (?,?,'shot_video',?,?)").run(cardId, nodeId, shotId, (over.generated ?? []).includes(key) ? 1 : 0);
    }
  });
  return { nodeId, card };
}

describe('shots.generateDrafts', () => {
  it('is registered on the project stream with schemas', () => {
    const def = discoverCommands().get('shots.generateDrafts');
    expect(def?.stream).toBe('project');
    expect(commandSchemas['shots.generateDrafts']).toBeDefined();
  });

  it('uses the project default: draft first off makes standard takes (V4-T08)', async () => {
    const r = await boot();
    const { nodeId } = seedNode(r);
    await r.ok('project.setDraftDefault', { draftFirst: false });
    await r.ok('shots.generateDrafts', { shotsNodeId: nodeId });
    expect(rows(r, 'SELECT kind FROM take').map((t) => t.kind)).toEqual(['standard', 'standard', 'standard']);
  });

  it('makes draft takes (480p) in script order and skips the waiting chained card', async () => {
    const r = await boot();
    const { nodeId, card } = seedNode(r);
    const before = r.open.events.store.lastSeq();
    const res = await r.ok<{ submitted: { cardId: string }[] }>('shots.generateDrafts', { shotsNodeId: nodeId });
    expect(res.submitted.map((s) => s.cardId)).toEqual([card['S1.SH01'], card['S1.SH02'], card['S2.SH01']]);
    const takes = rows(r, 'SELECT card_id, kind, request_json FROM take ORDER BY created_at, rowid');
    expect(takes.map((t) => t.kind)).toEqual(['draft', 'draft', 'draft']);
    expect(takes.map((t) => JSON.parse(t.request_json as string).settings.resolution)).toEqual(['480p', '480p', '480p']);
    // attempts are staged (and so enqueued for the limiter) in script order
    const evs = r.open.events.store.readAfter(before, 100).filter((e) => e.type === 'attempt.updated');
    expect(evs).toHaveLength(3);
    expect(rows(r, 'SELECT * FROM take WHERE card_id = ?', card['S1.SH03'])).toEqual([]);
    expect(rows(r, 'SELECT * FROM attempt')).toHaveLength(3);
    expect(rows(r, 'SELECT * FROM job')).toEqual([]);
  });

  it('skips already generated cards, and a card unblocked by approval is included on the next press', async () => {
    const r = await boot();
    const { nodeId, card } = seedNode(r, { generated: ['S1.SH01'] });
    const first = await r.ok<{ submitted: { cardId: string }[] }>('shots.generateDrafts', { shotsNodeId: nodeId });
    expect(first.submitted.map((s) => s.cardId)).toEqual([card['S1.SH02'], card['S2.SH01']]);
    r.open.tx((tx) => {
      tx.sqlite.prepare("UPDATE shot SET status = 'approved' WHERE folder_name = 'SH02' AND scene_id = 'sa'").run();
      // V8-T05: the approved take needs a ready last-frame asset before the chained shot may generate.
      tx.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('PV','video','take','v.mp4','ready','generated',1)").run();
      tx.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,created_at) VALUES ('PK','image','keyframe','k.png','ready','derived','PV',1)").run();
      tx.sqlite.prepare('UPDATE take SET approved_at = 1, output_asset_id = ? WHERE card_id = ?').run('PV', card['S1.SH02']);
    });
    const second = await r.ok<{ submitted: { cardId: string }[] }>('shots.generateDrafts', { shotsNodeId: nodeId });
    expect(second.submitted.map((s) => s.cardId)).toEqual([card['S1.SH03']]);
  });

  it('creates nothing before it is pressed and rejects an unknown node', async () => {
    const r = await boot();
    seedNode(r);
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
    expect(await r.call('shots.generateDrafts', { shotsNodeId: ulid() })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });
});
