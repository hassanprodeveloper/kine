// card.generate: take + attempt committed in one tx before any submit hook fires (Task 1.25, 04 §2).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import { createCatalog } from '../../catalog';
import catalogModule, { catalogModules } from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';
import { negativeSetting } from './generate';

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
  query<T>(type: string, payload: unknown): Promise<T>;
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
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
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
    async query<T>(type: string, payload: unknown) {
      const r = await call('query', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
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

describe('card.generate', () => {
  it('is registered on the project stream with schemas', () => {
    expect(discoverCommands().get('card.generate')?.stream).toBe('project');
    expect(commandSchemas['card.generate']).toBeDefined();
  });

  it('creates take T01 + attempt 1 (waiting) and updates the card', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    const { takeIds } = await r.ok<{ takeIds: string[] }>('card.generate', { cardId });
    expect(takeIds).toHaveLength(1);
    const take = rows(r, 'SELECT * FROM take')[0]!;
    expect(take).toMatchObject({ id: takeIds[0], card_id: cardId, number: 1, variant_index: 0, kind: 'draft', model_id: 'seedance-2.5', provider: 'byteplus', status: 'waiting', created_at: 5000 });
    expect(JSON.parse(take.request_json as string)).toMatchObject({
      prompt: 'A fox runs',
      modelId: 'seedance-2.5',
      provider: 'byteplus',
      durationSec: 5,
      settings: { resolution: '480p', draft: true },
      relPath: 'scenes/S012_rooftop/SH03/takes/T01_draft_480p_seedance-2-5.mp4',
    });
    expect(rows(r, 'SELECT * FROM attempt')).toEqual([
      expect.objectContaining({ take_id: takeIds[0], number: 1, trigger: 'user', state: 'waiting', pause_reason: null, auto_retry_count: 0, created_at: 5000 }),
    ]);
    expect(rows(r, 'SELECT * FROM job')).toEqual([]); // the job row belongs to the submit transaction (07 §8)
    expect(rows(r, 'SELECT * FROM card')[0]).toMatchObject({ current_take_id: takeIds[0], take_count: 1 });
  });

  it('the shot stage is generating after card.generate (ST-05)', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    await r.ok('card.generate', { cardId });
    expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'shot'", shotId)).toEqual([{ status: 'generating' }]);
  });

  it('refuses a chained shot while the previous shot is not approved, then generates after approval (C11)', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('prev','s1','0','SH02',5,'seedance-2.5','{}','{}','p')").run();
      tx.sqlite.prepare('UPDATE shot SET chain_prev = 1 WHERE id = ?').run(shotId);
    });
    const refused = await r.call('card.generate', { cardId });
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.error.code).toBe('dependency_blocked');
      expect(refused.error.message).toContain('SH02');
    }
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
    expect(rows(r, 'SELECT * FROM attempt')).toEqual([]);
    expect(rows(r, 'SELECT * FROM job')).toEqual([]);
    r.open.tx((tx) => {
      const q = (sql: string, ...a: unknown[]) => void tx.sqlite.prepare(sql).run(...a);
      q("UPDATE shot SET status = 'approved' WHERE id = 'prev'");
      // V8-T05: an approved previous shot also needs its ready last-frame asset.
      q("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('pc','n1','shot_video','prev')");
      q("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('PV','video','take','scenes/S012_rooftop/SH02/takes/T01_std_480p_m.mp4','ready','generated',1)");
      q("INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,created_at) VALUES ('PK','image','keyframe','scenes/S012_rooftop/SH02/keyframes/last_T01.png','ready','derived','PV',1)");
      q("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,approved_at,created_at) VALUES ('pt','pc',1,'standard','{}','ready','PV',1,1)");
    });
    expect(rows(r, 'SELECT * FROM attempt')).toEqual([]); // approving creates nothing
    await r.ok('card.generate', { cardId });
    expect(rows(r, 'SELECT * FROM attempt')).toHaveLength(1);
  });

  it('a chained shot starts from the previous shot approved take last-frame asset (V14-T02)', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    r.open.tx((tx) => {
      const q = (sql: string, ...a: unknown[]) => void tx.sqlite.prepare(sql).run(...a);
      q("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override,status) VALUES ('prev','s1','0','SH02',5,'seedance-2.5','{}','{}','p','approved')");
      q('UPDATE shot SET chain_prev = 1 WHERE id = ?', shotId);
      q("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('pc','n1','shot_video','prev')");
      q("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('PV','video','take','scenes/S012_rooftop/SH02/takes/T01_std_480p_m.mp4','ready','generated',1)");
      q("INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,created_at) VALUES ('PK','image','keyframe','scenes/S012_rooftop/SH02/keyframes/last_T01.png','ready','derived','PV',1)");
      q("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,approved_at,created_at) VALUES ('pt','pc',1,'standard','{}','ready','PV',1,1)");
    });
    await r.ok('card.generate', { cardId });
    const req = JSON.parse(rows(r, 'SELECT request_json FROM take WHERE card_id = ?', cardId)[0]!.request_json as string);
    expect(req.references).toEqual([{ assetId: 'PK', role: 'first_frame' }]);
    expect(JSON.stringify(req)).not.toContain('last_frame_url');
  });

  it('refuses a chained shot whose previous approved take has no ready last frame (V8-T05)', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    r.open.tx((tx) => {
      const q = (sql: string, ...a: unknown[]) => void tx.sqlite.prepare(sql).run(...a);
      q("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override,status) VALUES ('prev','s1','0','SH02',5,'seedance-2.5','{}','{}','p','approved')");
      q('UPDATE shot SET chain_prev = 1 WHERE id = ?', shotId);
      q("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('pc','n1','shot_video','prev')");
      q("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('PV','video','take','scenes/S012_rooftop/SH02/takes/T01_std_480p_m.mp4','ready','generated',1)");
      q("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,approved_at,created_at) VALUES ('pt','pc',1,'standard','{}','ready','PV',1,1)");
    });
    const res = await r.call('card.generate', { cardId });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('dependency_blocked');
      expect(res.error.message).toBe('The last frame of SH02 is not ready yet.');
    }
    expect(rows(r, 'SELECT * FROM take WHERE card_id = ?', cardId)).toHaveLength(0);
    expect(rows(r, 'SELECT * FROM attempt')).toHaveLength(0);
  });

  it('numbers later takes T02… per card and uses the manifest draft resolution', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    await r.ok('card.generate', { cardId });
    const { takeIds } = await r.ok<{ takeIds: string[] }>('card.generate', { cardId, force: true });
    const t2 = rows(r, 'SELECT * FROM take WHERE id = ?', takeIds[0])[0]!;
    expect(t2.number).toBe(2);
    expect(JSON.parse(t2.request_json as string).relPath).toBe('scenes/S012_rooftop/SH03/takes/T02_draft_480p_seedance-2-5.mp4');
    expect(rows(r, 'SELECT take_count FROM card')[0]!.take_count).toBe(2);
  });

  it('makes a draft take (manifest draft resolution) for a native-draft model, even without a draft setting', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    await r.ok('card.generate', { cardId });
    expect(rows(r, 'SELECT kind, request_json FROM take')[0]).toMatchObject({ kind: 'draft' });
    expect(JSON.parse(rows(r, 'SELECT request_json FROM take')[0]!.request_json as string).relPath).toContain('T01_draft_480p_');
  });

  describe('draft first (V4-T08, AS-07)', () => {
    const first = (r: Rig) => rows(r, 'SELECT kind, request_json FROM take')[0] as { kind: string; request_json: string };
    const setDefault = (r: Rig, draftFirst: boolean) => r.ok('project.setDraftDefault', { draftFirst });

    it('draftDefault false makes a standard take with no draft param at the manifest resolution', async () => {
      const r = await boot();
      const { cardId } = r.seed();
      await setDefault(r, false);
      await r.ok('card.generate', { cardId });
      const t = first(r);
      const req = JSON.parse(t.request_json) as { settings: Record<string, unknown>; relPath: string };
      expect(t.kind).toBe('standard');
      expect(req.settings.draft).toBe(false);
      expect(req.settings.resolution).not.toBe('480p');
      expect(req.relPath).toContain('_std_720p_');
    });

    it('card.generate {draft: true} overrides a false default, and {draft: false} a true one', async () => {
      const r = await boot();
      const a = r.seed();
      await setDefault(r, false);
      await r.ok('card.generate', { cardId: a.cardId, draft: true });
      expect(first(r)).toMatchObject({ kind: 'draft' });
      const r2 = await boot();
      const b = r2.seed();
      await setDefault(r2, true);
      await r2.ok('card.generate', { cardId: b.cardId, draft: false });
      expect(first(r2).kind).toBe('standard');
    });

    it('a model without native draft makes a standard take either way', async () => {
      const r = await boot();
      const { cardId } = r.seed({ modelId: 'seedance-2.0' });
      await r.ok('card.generate', { cardId, draft: true });
      expect(first(r).kind).toBe('standard');
    });
  });

  it('emits take.upserted, attempt.updated, card.upserted and stage.updated in one transaction', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    const before = r.open.events.store.lastSeq();
    const { takeIds } = await r.ok<{ takeIds: string[] }>('card.generate', { cardId });
    const evs = r.open.events.store.readAfter(before, 50);
    expect(evs.map((e) => e.type)).toEqual(['take.upserted', 'attempt.updated', 'card.upserted', 'stage.updated']);
    expect(evs[0]).toMatchObject({ entityId: takeIds[0], data: { card_id: cardId, number: 1, kind: 'draft', status: 'waiting', model_id: 'seedance-2.5', provider: 'byteplus' } });
    expect(evs[1]).toMatchObject({ data: { take_id: takeIds[0], number: 1, trigger: 'user', state: 'waiting' } });
    expect(evs[2]).toMatchObject({ entityId: cardId, data: { current_take_id: takeIds[0], take_count: 1 } });
  });

  it('a submit listener sees the committed take and attempt rows', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    const seen: { takes: number; attempts: number; state: unknown }[] = [];
    r.open.events.on('attempt.updated', (e) => {
      const a = r.open.db.sqlite.prepare('SELECT state FROM attempt WHERE take_id = ?').get(e.data.take_id) as { state: string } | undefined;
      seen.push({
        takes: (r.open.db.sqlite.prepare('SELECT COUNT(*) c FROM take').get() as { c: number }).c,
        attempts: (r.open.db.sqlite.prepare('SELECT COUNT(*) c FROM attempt').get() as { c: number }).c,
        state: a?.state,
      });
    });
    await r.ok('card.generate', { cardId });
    expect(seen).toEqual([{ takes: 1, attempts: 1, state: 'waiting' }]);
  });

  it('rolls back everything when the card is invalid', async () => {
    const r = await boot();
    expect(await r.call('card.generate', { cardId: ulid() })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
  });

  it('rejects variants above the model maximum (DL-16: video max 1)', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    expect(await r.call('card.generate', { cardId, variants: 2 })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
  });

  it('rejects a shot without a prompt or without a known model', async () => {
    const r = await boot();
    const a = r.seed({ prompt: null });
    expect(await r.call('card.generate', { cardId: a.cardId })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    const r2 = await boot();
    const b = r2.seed({ modelId: 'nope-1' });
    expect(await r2.call('card.generate', { cardId: b.cardId })).toMatchObject({ ok: false, error: { code: 'model_unavailable' } });
  });
  it('a fresh shot with no model and no defaults generates with the first usable video model (DL-93)', async () => {
    const r = await boot();
    const { cardId } = r.seed({ modelId: null });
    const first = createCatalog(catalogModules).models().find((m) => m.modality === 'video')!.id;
    await r.ok('card.generate', { cardId });
    const take = rows(r, 'SELECT model_id, request_json FROM take')[0]!;
    expect(take.model_id).toBe(first);
    expect(JSON.parse(take.request_json as string)).toMatchObject({ modelId: first });
  });

  it('the film default (project settings_json.defaultVideoModel) is used when the shot has none (DL-93)', async () => {
    const r = await boot();
    const { cardId } = r.seed({ modelId: null });
    r.open.tx((tx) => void tx.sqlite.prepare("UPDATE project SET settings_json = json_set(settings_json, '$.defaultVideoModel', 'seedance-2.5')").run());
    await r.ok('card.generate', { cardId });
    expect(rows(r, 'SELECT model_id FROM take')[0]).toMatchObject({ model_id: 'seedance-2.5' });
  });
});

describe('card.generate intent dedupe (ST-07)', () => {
  it('returns the existing take for an identical call; a prompt edit or force creates a new one', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    const a = await r.ok<{ takeIds: string[]; deduped?: true }>('card.generate', { cardId });
    expect(a.deduped).toBeUndefined();
    const b = await r.ok<{ takeIds: string[]; deduped?: true }>('card.generate', { cardId });
    expect(b).toEqual({ takeIds: a.takeIds, deduped: true });
    expect(rows(r, 'SELECT * FROM take')).toHaveLength(1);
    r.open.tx((tx) => void tx.sqlite.prepare("UPDATE shot SET prompt_override = 'A fox sleeps' WHERE id = ?").run(shotId));
    const c = await r.ok<{ takeIds: string[]; deduped?: true }>('card.generate', { cardId });
    expect(c.deduped).toBeUndefined();
    expect(c.takeIds).not.toEqual(a.takeIds);
    const d = await r.ok<{ takeIds: string[]; deduped?: true }>('card.generate', { cardId, force: true });
    expect(d.deduped).toBeUndefined();
    expect(rows(r, 'SELECT * FROM take')).toHaveLength(3);
  });

  it('does not dedupe against a failed take', async () => {
    const r = await boot();
    const { cardId } = r.seed();
    await r.ok('card.generate', { cardId });
    r.open.tx((tx) => void tx.sqlite.prepare("UPDATE take SET status = 'failed'").run());
    const b = await r.ok<{ deduped?: true }>('card.generate', { cardId });
    expect(b.deduped).toBeUndefined();
    expect(rows(r, 'SELECT * FROM take')).toHaveLength(2);
  });
});

describe('card.generate formatted prompt (V7-T12, SG-08)', () => {
  const threeCuts = (r: Rig, shotId: string): void => {
    r.open.tx((tx) => {
      tx.sqlite.prepare("UPDATE shot SET prompt_override = NULL, spec_json = '{}' WHERE id = ?").run(shotId);
      const ins = tx.sqlite.prepare('INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,framing,angle,move,action,dialogue,refs_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
      [[1, 0, 2, 'A fox wakes'], [2, 2, 4, 'The fox stretches'], [3, 4, 5, 'The fox leaves']].forEach(([o, a, b, t]) =>
        ins.run(`${shotId}:${o}`, shotId, o, a, b, null, null, null, t, null, '[]'));
    });
  };
  const sent = (r: Rig): string => (JSON.parse(rows(r, 'SELECT request_json FROM take')[0]!.request_json as string) as { prompt: string }).prompt;

  it('sends the override byte for byte when set', async () => {
    const r = await boot();
    const { cardId } = r.seed({ prompt: '  A fox runs\n' });
    await r.ok('card.generate', { cardId });
    expect(sent(r)).toBe('  A fox runs\n');
  });

  it('a shot written by split (override NULL, text in spec) sends the formatter text with the constants block (V17-T09, A-V17-9)', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    r.open.tx((tx) => {
      const bible = { place: 'Cellar', time: 'Night', weather: 'Rain', light: 'Warm lamp', present: [{ subjectId: null, name: 'Ana' }], carriesOver: [] };
      tx.sqlite.prepare('UPDATE scene SET bible_json = ? WHERE id = ?').run(JSON.stringify(bible), 's1');
      tx.sqlite.prepare("UPDATE shot SET prompt_override = NULL, spec_json = ? WHERE id = ?").run(JSON.stringify({ subjectAction: 'A fox runs', durationSec: 5 }), shotId);
    });
    await r.ok('card.generate', { cardId });
    const text = sent(r);
    expect(text).toContain('Scene constants:');
    expect(text).toContain('Place: Cellar');
    expect(text).toContain('A fox runs');
  });

  it('a split-written shot that references a character sends the ownership sentence (V17-T09)', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    r.open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('ana','character','Ana','ana','n1')").run();
      const spec = { subjectAction: 'Ana runs', durationSec: 5, references: [{ role: 'character', subjectId: 'ana', lookId: null, assetId: 'asset-ana', purpose: null }] };
      tx.sqlite.prepare('UPDATE shot SET prompt_override = NULL, spec_json = ? WHERE id = ?').run(JSON.stringify(spec), shotId);
    });
    await r.ok('card.generate', { cardId });
    expect(sent(r)).toMatch(/The person in .+ is Ana\./);
  });

  it('sends the formatter text with timed blocks when the override is cleared', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    threeCuts(r, shotId);
    await r.ok('card.generate', { cardId });
    const text = sent(r);
    expect(text).toContain('0–2s:');
    expect(text).toContain('2–4s:');
    expect(text).toContain('4–5s:');
    const preview = await r.query<{ prompt: string }>('shot.promptPreview', { shotId });
    expect(text).toBe(preview.prompt);
  });

  it('keyframe takes send the same formatted text', async () => {
    const r = await boot();
    const { shotId } = r.seed();
    threeCuts(r, shotId);
    const kf = ulid();
    r.open.tx((tx) => {
      tx.sqlite.prepare('UPDATE project SET settings_json = ?').run(JSON.stringify({ defaultImageModel: 'seedream-5.5' }));
      tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','keyframe_start',?)").run(kf, shotId);
    });
    const res = await r.call('card.generate', { cardId: kf });
    expect(res.ok ? '' : res.error.message).toBe('');
    expect(sent(r)).toContain('0–2s:');
  });

  it('refuses an empty override with no action text, creating nothing', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed({ prompt: '' });
    r.open.tx((tx) => void tx.sqlite.prepare("UPDATE shot SET prompt_override = NULL WHERE id = ?").run(shotId));
    const res = await r.call('card.generate', { cardId });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toBe('shot has no prompt');
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
  });

  it('puts a field negative on the negative_prompt param only', () => {
    const m = (negativePrompt: string, keys: string[]) => ({ capabilities: { negativePrompt }, params: keys.map((key) => ({ key })) });
    expect(negativeSetting(m('field', ['negative_prompt']), 'blur')).toEqual({ negative_prompt: 'blur' });
    expect(negativeSetting(m('inline', ['negative_prompt']), 'blur')).toEqual({});
    expect(negativeSetting(m('field', []), 'blur')).toEqual({});
  });

  it('refuses a too-long formatted prompt with preflight_failed and creates nothing', async () => {
    const r = await boot();
    const { cardId, shotId } = r.seed();
    threeCuts(r, shotId);
    r.open.tx((tx) => void tx.sqlite.prepare('UPDATE shot_cut SET action = ?').run('x'.repeat(2000)));
    const res = await r.call('card.generate', { cardId });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('preflight_failed');
    expect(rows(r, 'SELECT * FROM take')).toEqual([]);
    expect(rows(r, 'SELECT * FROM job')).toEqual([]);
  });
});
