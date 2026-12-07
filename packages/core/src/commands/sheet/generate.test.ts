// sheet.generate and sheet.promptPreview (Task 2.06): node-first sheet takes from the three-view templates.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { finalizeTake } from '../../domain/finalize';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sheet-'))));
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
  settings: { set(k: 'defaults', v: unknown): void };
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
  let settings!: Rig['settings'];
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void ((projects = c.get('projects')), (settings = c.get('settings') as unknown as Rig['settings'])) });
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
    settings,
    call: (type, payload) => call('command', type, payload, stream),
    async query<T>(type: string, payload: unknown) {
      const r = await call('query', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code}`);
      return r.data as T;
    },
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}


const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);
const eventTypes = (r: Rig): string[] => rows(r, 'SELECT type FROM event ORDER BY seq').map((x) => x['type'] as string);

interface Created { subjectId: string; nodeId: string; lookId: string; cardId: string }
const createSubject = (r: Rig, kind: 'character' | 'prop' | 'location', name: string, fields?: Record<string, string | null>) =>
  r.ok<Created>('subject.create', { kind, name, ...(fields ? { fields } : {}) });
const setProject = (r: Rig, set: string, v: unknown): void => void r.open.db.sqlite.prepare(`UPDATE project SET ${set} = ?`).run(JSON.stringify(v));
const takes = (r: Rig) => rows(r, 'SELECT * FROM take ORDER BY number');

describe('sheet.generate intent dedupe (ST-07)', () => {
  it('returns the existing take for an identical call; force spends again', async () => {
    const r = await boot();
    setProject(r, 'settings_json', { defaultImageModel: 'seedream-5.5' });
    const c = await createSubject(r, 'prop', 'Key');
    const a = await r.ok<{ takeIds: string[]; deduped?: true }>('sheet.generate', { lookId: c.lookId });
    const b = await r.ok<{ takeIds: string[]; deduped?: true }>('sheet.generate', { lookId: c.lookId });
    expect(b).toMatchObject({ takeIds: a.takeIds, deduped: true });
    expect(takes(r)).toHaveLength(1);
    const d = await r.ok<{ deduped?: true }>('sheet.generate', { lookId: c.lookId, force: true });
    expect(d.deduped).toBeUndefined();
    expect(takes(r)).toHaveLength(2);
  });
});

describe('sheet.generate', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('sheet.generate')?.stream).toBe('project');
    expect(commandSchemas['sheet.generate']).toBeDefined();
  });

  it('commits card take, attempt (waiting) and events with the template prompt and the Seedream params', async () => {
    const r = await boot();
    setProject(r, 'settings_json', { defaultImageModel: 'seedream-5.5' });
    setProject(r, 'style_json', { lens: '35mm' });
    const c = await createSubject(r, 'character', 'Ali', { role: 'courier' });
    const { cardId, takeIds } = await r.ok<{ cardId: string; takeIds: string[] }>('sheet.generate', { lookId: c.lookId, draft: false });
    expect(cardId).toBe(c.cardId);
    expect(takeIds).toHaveLength(1);
    expect(takes(r)[0]).toMatchObject({ id: takeIds[0], card_id: cardId, number: 1, variant_index: 0, kind: 'standard', model_id: 'seedream-5.5', provider: 'byteplus', status: 'waiting', created_at: 5000 });
    const req = JSON.parse(takes(r)[0]!['request_json'] as string);
    expect(req).toEqual({
      prompt: expect.stringContaining('Character sheet of Ali'),
      modelId: 'seedream-5.5',
      provider: 'byteplus',
      settings: { size: '2560x1440', output_format: 'png', watermark: false, response_format: 'url', background: 'opaque' },
      relPath: 'sheets/characters/ali/variant-1/sheet_v01.png',
      assetRole: 'sheet',
      intentKey: expect.any(String),
    });
    expect(req.prompt).toContain('role courier');
    expect(req.prompt.endsWith('Style: lens 35mm.')).toBe(true);
    expect(rows(r, 'SELECT * FROM attempt')).toEqual([expect.objectContaining({ take_id: takeIds[0], number: 1, trigger: 'user', state: 'waiting' })]);
    expect(rows(r, 'SELECT * FROM job')).toEqual([]);
    expect(rows(r, 'SELECT * FROM card WHERE id = ?', cardId)[0]).toMatchObject({ current_take_id: takeIds[0], take_count: 1 });
    const types = eventTypes(r);
    expect(types).toEqual(expect.arrayContaining(['take.upserted', 'attempt.updated', 'card.upserted']));
  });

  it('uses the edited prompt verbatim and the payload model, and numbers later takes and sheet versions', async () => {
    const r = await boot();
    const c = await createSubject(r, 'prop', 'Brass key');
    await r.ok('sheet.generate', { lookId: c.lookId, prompt: '  My own prompt  ', modelId: 'seedream-5.5' });
    await r.ok('sheet.generate', { lookId: c.lookId, modelId: 'seedream-5.5' });
    const [t1, t2] = takes(r).map((t) => JSON.parse(t['request_json'] as string));
    expect(t1.prompt).toBe('My own prompt');
    expect(t1.relPath).toBe('sheets/props/brass-key/variant-1/sheet_v01.png');
    expect(t2.prompt).toContain('Prop sheet of Brass key');
    expect(t2.relPath).toBe('sheets/props/brass-key/variant-1/sheet_v02.png');
    expect(takes(r).map((t) => t['number'])).toEqual([1, 2]);
  });

  it('falls back from the project image model to the app default; no model at all is invalid_request', async () => {
    const r = await boot();
    const c = await createSubject(r, 'location', 'Rooftop');
    expect(code(await r.call('sheet.generate', { lookId: c.lookId }))).toBe('invalid_request');
    r.settings.set('defaults', { imageModel: 'seedream-5.5', videoModel: null, aspect: null, resolution: null, duration: null, draft: false });
    await r.ok('sheet.generate', { lookId: c.lookId });
    expect(takes(r)[0]!['model_id']).toBe('seedream-5.5');
    expect(JSON.parse(takes(r)[0]!['request_json'] as string).prompt).toContain('One wide establishing image of Rooftop');
  });

  it('rejects unknown looks, unknown or non-image models, and locked looks (nothing written)', async () => {
    const r = await boot();
    setProject(r, 'settings_json', { defaultImageModel: 'seedream-5.5' });
    const c = await createSubject(r, 'prop', 'Key');
    expect(code(await r.call('sheet.generate', { lookId: ulid() }))).toBe('invalid_request');
    expect(code(await r.call('sheet.generate', { lookId: c.lookId, modelId: 'nope' }))).toBe('model_unavailable');
    expect(code(await r.call('sheet.generate', { lookId: c.lookId, modelId: 'seedance-2.5' }))).toBe('invalid_request');
    r.open.db.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('a1','image','sheet','sheets/props/key/default/sheet_v01.png','ready','generated','image/png',1)").run();
    r.open.db.sqlite.prepare("UPDATE look SET locked_sheet_asset_id = 'a1', locked_at = 1").run();
    const res = await r.call('sheet.generate', { lookId: c.lookId });
    expect(code(res)).toBe('locked');
    expect(!res.ok && res.error.message).toBe('Unlock or edit the look to create a new one.');
    expect(takes(r)).toEqual([]);
  });

  it('a locked look that a shot uses names the shot and suggests a new variant', async () => {
    const r = await boot();
    setProject(r, 'settings_json', { defaultImageModel: 'seedream-5.5' });
    const c = await createSubject(r, 'prop', 'Key');
    const sql = r.open.db.sqlite;
    sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('a1','image','sheet','sheets/props/key/default/sheet_v01.png','ready','generated','image/png',1)").run();
    sql.prepare("UPDATE look SET locked_sheet_asset_id = 'a1', locked_at = 1").run();
    sql.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
    sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('sh', 'sc', 'a0', 'SH01', 5, '{}')").run();
    sql.prepare("INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('sh',?,?)").run(c.subjectId, c.lookId);
    const res = await r.call('sheet.generate', { lookId: c.lookId });
    expect(code(res)).toBe('locked');
    expect(!res.ok && res.error.message).toBe('The look is locked and used by 1 shot. Add a new variant to change the sheet.');
    expect(takes(r)).toEqual([]);
  });

  it('a locked look that only an approved scene uses names the scene and suggests a new variant', async () => {
    const r = await boot();
    setProject(r, 'settings_json', { defaultImageModel: 'seedream-5.5' });
    const c = await createSubject(r, 'prop', 'Key');
    const sql = r.open.db.sqlite;
    sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('a1','image','sheet','sheets/props/key/default/sheet_v01.png','ready','generated','image/png',1)").run();
    sql.prepare("UPDATE look SET locked_sheet_asset_id = 'a1', locked_at = 1").run();
    sql.exec("INSERT INTO scene (id,order_key,folder_name,approved_at) VALUES ('sc','a0','S001_x',5)");
    sql.prepare("INSERT INTO scene_subject (scene_id,subject_id,look_id) VALUES ('sc',?,?)").run(c.subjectId, c.lookId);
    const res = await r.call('sheet.generate', { lookId: c.lookId });
    expect(code(res)).toBe('locked');
    expect(!res.ok && res.error.message).toBe('The look is locked and used by 1 approved scene. Add a new variant to change the sheet.');
    expect(takes(r)).toEqual([]);
  });

  it('DL-84: generate on a second variant adds a take to that variant\'s sheet card and creates no look; a locked look is still refused', async () => {
    const r = await boot();
    setProject(r, 'settings_json', { defaultImageModel: 'seedream-5.5' });
    const c = await createSubject(r, 'character', 'Ali');
    const suit = await r.ok<{ lookId: string; cardId: string }>('look.create', { subjectId: c.subjectId, name: 'Suit', description: 'in a suit' });
    const { cardId, takeIds } = await r.ok<{ cardId: string; takeIds: string[] }>('sheet.generate', { lookId: suit.lookId, prompt: 'Written prompt' });
    expect(cardId).toBe(suit.cardId);
    expect(rows(r, 'SELECT id FROM look WHERE subject_id = ?', c.subjectId)).toHaveLength(2);
    expect(JSON.parse(takes(r)[0]!['request_json'] as string)).toMatchObject({ prompt: 'Written prompt', relPath: 'sheets/characters/ali/suit/sheet_v01.png' });
    expect(takeIds).toHaveLength(1);
    expect(code(await r.call('sheet.generate', { subjectId: c.subjectId, name: 'X', prompt: 'p' }))).toBe('invalid_request');
    r.open.db.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('a1','image','sheet','sheets/characters/ali/default/sheet_v01.png','ready','generated','image/png',1)").run();
    r.open.db.sqlite.prepare("UPDATE look SET locked_sheet_asset_id = 'a1', locked_at = 1 WHERE id = ?").run(c.lookId);
    expect(code(await r.call('sheet.generate', { lookId: c.lookId }))).toBe('locked');
  });
});

describe('sheet draft first (V4-T10, DL-115)', () => {
  const req = (r: Rig, i: number) => JSON.parse(takes(r)[i]!['request_json'] as string);
  async function draftSheet(r: Rig) {
    setProject(r, 'settings_json', { defaultImageModel: 'seedream-5.5' });
    const c = await createSubject(r, 'prop', 'Key');
    const { takeIds } = await r.ok<{ takeIds: string[] }>('sheet.generate', { lookId: c.lookId });
    return { c, draftId: takeIds[0]! };
  }
  const makeReady = (r: Rig, takeId: string): void => {
    const sql = r.open.db.sqlite;
    sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('d1','image','sheet','sheets/props/key/variant-1/sheet_v01.png','ready','generated','image/png',1)").run();
    sql.prepare("UPDATE take SET status = 'ready', output_asset_id = 'd1' WHERE id = ?").run(takeId);
  };

  it('defaults to a draft at 1280x720; draft:false is a standard 2560x1440 take', async () => {
    const r = await boot();
    const { c } = await draftSheet(r);
    expect(takes(r)[0]).toMatchObject({ kind: 'draft' });
    expect(req(r, 0).settings.size).toBe('1280x720');
    await r.ok('sheet.generate', { lookId: c.lookId, draft: false });
    expect(takes(r)[1]).toMatchObject({ kind: 'standard' });
    expect(req(r, 1).settings.size).toBe('2560x1440');
  });

  it('finalizes a ready draft into a full-size final with the draft as primary reference; a repeat is already_finalizing', async () => {
    const r = await boot();
    const { draftId } = await draftSheet(r);
    makeReady(r, draftId);
    const res = await r.ok<{ takeId: string; outcome: string }>('take.finalize', { takeId: draftId });
    expect(res.outcome).toBe('submitted');
    const t = takes(r).find((x) => x['id'] === res.takeId)!;
    expect(t).toMatchObject({ kind: 'final', parent_take_id: draftId });
    const f = JSON.parse(t['request_json'] as string);
    expect(f.settings.size).toBe('2560x1440');
    expect(f.prompt).toBe(req(r, 0).prompt);
    expect(f.references[0]).toMatchObject({ relPath: 'sheets/props/key/variant-1/sheet_v01.png' });
    expect(await r.ok('take.finalize', { takeId: draftId })).toMatchObject({ takeId: res.takeId, outcome: 'already_finalizing' });
  });

  it('a model with no size param makes a standard take and a one-line quote regardless of draft', async () => {
    const r = await boot();
    const c = await createSubject(r, 'prop', 'Key');
    await r.ok('sheet.generate', { lookId: c.lookId, modelId: 'gemini-3-pro-image', draft: true });
    expect(takes(r)[0]).toMatchObject({ kind: 'standard', model_id: 'gemini-3-pro-image' });
    expect((await r.query<{ items: unknown[] }>('sheet.quote', { lookId: c.lookId, modelId: 'gemini-3-pro-image', draft: true })).items).toHaveLength(1);
  });

  it('refuses to finalize a draft whose model takes no reference image', async () => {
    const r = await boot();
    const { draftId } = await draftSheet(r);
    makeReady(r, draftId);
    const noRefs = { id: 'seedream-5.5', displayName: 'NoRef', modality: 'image', capabilities: { refs: { images: 0 } } };
    expect(() =>
      r.open.tx((tx) => finalizeTake(tx, r.open, { clientId: LOCAL_DESKTOP_CLIENT_ID }, 5000, { get: () => noRefs as never }, { takeId: draftId }, {} as never)),
    ).toThrow(/NoRef cannot use a reference image/);
    expect(takes(r)).toHaveLength(1);
  });

  it('quotes two lines for a draft and one without', async () => {
    const r = await boot();
    const { c } = await draftSheet(r);
    const lines = async (draft: boolean) => (await r.query<{ items: unknown[] }>('sheet.quote', { lookId: c.lookId, draft })).items.length;
    expect(await lines(true)).toBe(2);
    expect(await lines(false)).toBe(1);
  });
});
