// project.create/open/close, projects.list and project.snapshot through the real engine (Task 1.17).
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, querySchemas, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import { VISUAL_STYLE_PRESETS } from '../../film/presets';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import { LOCK_REL } from '../../project/lock';
import llmModule from '../../llm/llm.module';
import projectModule from '../../project/project.module';
import type { ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';
import { discoverQueries } from '../../queries/registry';

type Result = Extract<Envelope, { kind: 'result' }>;
type Frame = Extract<Envelope, { kind: 'frame' }>;

interface Rig {
  engine: Engine;
  send(m: unknown): void;
  sent: Envelope[];
  projects: ProjectService;
  runTimers(): void;
  call(kind: 'command' | 'query', type: string, payload: unknown, stream?: string): Promise<Result>;
  ok<T = unknown>(kind: 'command' | 'query', type: string, payload: unknown, stream?: string): Promise<T>;
}

const migrations = resolve(__dirname, '../../../../../migrations');
/** `schema_version` mirrors the migration count (02 §3, Q-2-43): read from the journal, never a literal. */
const migrationCount = (JSON.parse(readFileSync(join(migrations, 'project', 'meta', '_journal.json'), 'utf8')) as { entries: unknown[] }).entries.length;
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-cmd-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot(): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const pending: { cb: () => void }[] = [];
  const timers: Timers = {
    setTimeout: (cb) => {
      const t = { cb };
      pending.push(t);
      return t;
    },
    clearTimeout: (h) => void pending.splice(pending.indexOf(h as (typeof pending)[number]) >>> 0, 1),
  };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 7777 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, llmModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call: Rig['call'] = async (kind, type, payload, stream = 'app') => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 50; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const ok: Rig['ok'] = async (kind, type, payload, stream) => {
    const r = await call(kind, type, payload, stream);
    if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
    return r.data as never;
  };
  return { engine, send, sent, projects, runTimers: () => pending.splice(0).forEach((t) => t.cb()), call, ok };
}

describe('project.create brain (DL-134)', () => {
  const brainOf = (r: Rig, id: string): string => (r.projects.current(id)!.db.sqlite.prepare('SELECT brain_json AS j FROM project').get() as { j: string }).j;

  it('stores the given brain', async () => {
    const r = await boot();
    const brain = { backend: 'claude-cli', model: 'sonnet', effort: 'high' };
    const created = await r.ok<{ id: string }>('command', 'project.create', { name: 'With brain', brain });
    await r.ok('command', 'project.open', { id: created.id });
    expect(JSON.parse(brainOf(r, created.id))).toEqual(brain);
  });

  it("keeps '{}' without a brain", async () => {
    const r = await boot();
    const created = await r.ok<{ id: string }>('command', 'project.create', { name: 'No brain' });
    await r.ok('command', 'project.open', { id: created.id });
    expect(brainOf(r, created.id)).toBe('{}');
  });

  it('refuses an invalid brain and creates nothing', async () => {
    const r = await boot();
    for (const brain of [{ backend: 'claude-cli', model: 'nope', effort: 'high' }, { backend: 'unknown', model: 'opus', effort: 'high' }, { backend: 'claude-cli', model: 'opus', effort: 'Bad' }]) {
      const res = await r.call('command', 'project.create', { name: 'Bad', brain });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('invalid_request');
    }
    const list = await r.ok<{ projects?: unknown[] } | unknown[]>('query', 'projects.list', {});
    expect(Array.isArray(list) ? list : (list.projects ?? [])).toHaveLength(0);
  });
});

describe('contracts', () => {
  it('registers project.create/open/close with schemas from @kine/schema', () => {
    const cmds = discoverCommands();
    for (const t of ['project.create', 'project.open', 'project.close']) {
      expect(cmds.get(t)?.stream, t).toBe('app');
      expect(commandSchemas[t], t).toBeDefined();
    }
    expect(discoverQueries().get('projects.list')?.stream).toBe('app');
    expect(discoverQueries().get('project.snapshot')?.stream).toBe('project');
    expect(querySchemas['project.snapshot']).toBeDefined();
  });

  it('registers rename/trash (handlers added by 1.18)', () => {
    expect(discoverCommands().has('project.rename')).toBe(true);
    expect(discoverCommands().has('project.trash')).toBe(true);
  });
});

describe('project lifecycle over the engine', () => {
  it('create -> list -> open -> snapshot -> close', async () => {
    const r = await boot();
    const created = await r.ok<{ id: string; slug: string; absPath: string; warnings: string[] }>('command', 'project.create', { name: 'Test Film' });
    expect(created).toMatchObject({ slug: 'test-film', warnings: [] });
    expect(created.absPath).toBe(join(resolve(dir, 'projects'), 'test-film'));

    const list = await r.ok<{ projects: { id: string; name: string; missing: boolean; lastOpenedAt: number | null }[] }>('query', 'projects.list', {});
    expect(list.projects).toEqual([expect.objectContaining({ id: created.id, name: 'Test Film', missing: false, lastOpenedAt: null })]);

    expect(await r.ok('command', 'project.open', { id: created.id })).toEqual({ id: created.id, readOnly: false });
    expect(existsSync(join(created.absPath, LOCK_REL))).toBe(true);
    const list2 = await r.ok<{ projects: { lastOpenedAt: number | null }[] }>('query', 'projects.list', {});
    expect(list2.projects[0]!.lastOpenedAt).toBe(7777);

    const snap = await r.ok<Record<string, unknown>>('query', 'project.snapshot', {}, `project:${created.id}`);
    expect(snap).toMatchObject({ project: { id: created.id, name: 'Test Film', slug: 'test-film', schema_version: migrationCount }, lastSeq: 1, nodes: [expect.objectContaining({ type: 'script', idem_key: 'script', state: 'ready', canvas: 'root' })], scenes: [], subjects: [], looks: [], identities: [], cards: [], takes: [], attempts: [] });

    expect(await r.ok('command', 'project.close', { id: created.id })).toEqual({ id: created.id });
    expect(existsSync(join(created.absPath, LOCK_REL))).toBe(false);
    const after = await r.call('query', 'project.snapshot', {}, `project:${created.id}`);
    expect(after).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });

  it('creates under the fixed films root (DL-95), and rejects bad payloads', async () => {
    const r = await boot();
    const created = await r.ok<{ absPath: string }>('command', 'project.create', { name: 'Elsewhere' });
    expect(created.absPath).toBe(join(resolve(dir, 'projects'), 'elsewhere'));
    expect(await r.call('command', 'project.create', { name: '   ' })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(await r.call('command', 'project.open', { id: 'nope' })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(await r.call('command', 'project.open', { id: ulid() })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });

  it('stores the film brief, seeds style_json and the film default model on create (DL-97)', async () => {
    const r = await boot();
    const brief = { type: 'romance', style: 'anime', aspectRatio: '16:9', tone: ['warm'], length: 'short' } as const;
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Briefed', brief, defaultVideoModel: 'seedance-2.5' });
    await r.ok('command', 'project.open', { id: p.id });
    const row = r.projects.current(p.id)!.db.sqlite.prepare('SELECT brief_json, style_json, settings_json FROM project').get() as Record<string, string>;
    expect(JSON.parse(row.brief_json!)).toEqual(brief);
    expect(JSON.parse(row.style_json!)).toEqual({ ...VISUAL_STYLE_PRESETS.anime.seed, freeText: null });
    expect(JSON.parse(row.settings_json!)).toEqual({ defaultVideoModel: 'seedance-2.5' });
    const snap = await r.ok<{ project: { brief: unknown; style: unknown } }>('query', 'project.snapshot', {}, `project:${p.id}`);
    expect(snap.project.brief).toEqual(brief);
    expect(snap.project.style).toEqual({ ...VISUAL_STYLE_PRESETS.anime.seed, freeText: null });
  });

  it('create without a brief leaves brief null and style empty (DL-97)', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Plain' });
    await r.ok('command', 'project.open', { id: p.id });
    const snap = await r.ok<{ project: { brief: unknown; style: unknown; settings: unknown } }>('query', 'project.snapshot', {}, `project:${p.id}`);
    expect(snap.project).toMatchObject({ brief: null, style: {}, settings: {} });
  });

  it('snapshot carries the V3 fields at their defaults (V3-T02)', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'V3' });
    await r.ok('command', 'project.open', { id: p.id });
    const snap = await r.ok<{ project: Record<string, unknown> }>('query', 'project.snapshot', {}, `project:${p.id}`);
    expect(snap.project).toMatchObject({
      video_type: 'custom', preferences: { fields: {}, custom: [], profileOverrides: {} }, benchmark: null,
      style_policy: { inAssetImages: true, inVideoPrompts: true }, style_lock: null,
    });
  });

  it('snapshot lists root nodes and scenes; interrupted nodes after reopen', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Snap' });
    await r.ok('command', 'project.open', { id: p.id });
    const open = r.projects.current(p.id)!;
    open.tx((tx) => {
      const ins = tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES (?,?,?,?,?,'none',1,1)");
      ins.run('n-root', 'scenes', 'root', 'scenes:v1', 'working');
      ins.run('n-sub', 'shots', 'scene:s1', 'shot:h1', 'ready');
      tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name,slugline) VALUES ('s2','b','S002_b','INT. B'), ('s1','a','S001_a',NULL)").run();
    });
    await r.ok('command', 'project.close', { id: p.id });
    await r.ok('command', 'project.open', { id: p.id });
    const snap = await r.ok<{ lastSeq: number; nodes: { id: string; state: string; state_reason: { code: string } | null }[]; scenes: { id: string; slugline: string | null }[] }>('query', 'project.snapshot', {}, `project:${p.id}`);
    expect(snap.nodes.map((n) => [n.id, n.state, n.state_reason?.code ?? null])).toEqual([['n-root', 'interrupted', 'interrupted'], [expect.any(String), 'ready', null]]);
    expect(snap.scenes.map((s) => s.id)).toEqual(['s1', 's2']);
    expect(snap.lastSeq).toBe(2);
  });

  it('a second engine (another app instance) cannot open a project the first holds; asks nothing', async () => {
    const a = await boot();
    const p = await a.ok<{ id: string }>('command', 'project.create', { name: 'Shared' });
    await a.ok('command', 'project.open', { id: p.id });
    const b = await boot();
    const denied = await b.call('command', 'project.open', { id: p.id });
    expect(denied).toMatchObject({ ok: false, error: { code: 'locked', message: 'Open in another window' } });
    await a.ok('command', 'project.close', { id: p.id });
    expect(await b.ok('command', 'project.open', { id: p.id })).toMatchObject({ id: p.id });
  });

  it('projects.list flags a project whose folder is gone', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string; absPath: string }>('command', 'project.create', { name: 'Gone' });
    rmSync(p.absPath, { recursive: true });
    const list = await r.ok<{ projects: { id: string; missing: boolean }[] }>('query', 'projects.list', {});
    expect(list.projects.find((x) => x.id === p.id)?.missing).toBe(true);
  });

  it('serves the project stream: subscribe, then live events arrive as frames', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Live' });
    expect(await r.call('command', 'project.open', { id: p.id })).toMatchObject({ ok: true });
    const stream = `project:${p.id}`;
    const subId = ulid();
    r.send({ kind: 'subscribe', id: subId, stream, afterSeq: 1 });
    for (let i = 0; i < 20 && !r.sent.some((m) => m.kind === 'result' && m.id === subId); i++) await new Promise((res) => setTimeout(res, 2));
    expect(r.sent.find((m) => m.kind === 'result' && m.id === subId)).toMatchObject({ ok: true });

    const open = r.projects.current(p.id)!;
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','root','shots:x','ready','none',1,1)").run();
      open.events.emit([{ type: 'node.upserted', entityId: 'n', data: { type: 'shots', state: 'ready' } }]);
    });
    r.runTimers();
    const frames = r.sent.filter((m): m is Frame => m.kind === 'frame');
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ stream, fromSeq: 2, toSeq: 2, events: [{ type: 'node.upserted', entityId: 'n', seq: 2 }] });

    // Replay: a later subscriber from seq 0 gets the stored event.
    const sub2 = ulid();
    r.send({ kind: 'subscribe', id: sub2, stream, afterSeq: 0 });
    await new Promise((res) => setTimeout(res, 10));
    expect(r.sent.filter((m): m is Frame => m.kind === 'frame')).toHaveLength(2);
  });

  it('subscribing to a project that is not open is rejected', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Closed' });
    const id = ulid();
    r.send({ kind: 'subscribe', id, stream: `project:${p.id}`, afterSeq: null });
    await new Promise((res) => setTimeout(res, 10));
    expect(r.sent.find((m) => m.kind === 'result' && m.id === id)).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });
});

describe('preferences (V3-T01, SL-02)', () => {
  const brief = { type: 'drama', style: 'anime', aspectRatio: '16:9', tone: ['warm'], length: 'short' };
  const row = (r: Rig, id: string) => {
    const sqlite = r.projects.current(id)!.db.sqlite;
    const p = sqlite.prepare('SELECT preferences_json AS p, settings_json AS s, brief_json AS b FROM project').get() as { p: string; s: string; b: string | null };
    return { prefs: JSON.parse(p.p) as { fields: Record<string, { value: unknown; source: string }>; custom: { key: string }[] }, settings: JSON.parse(p.s) as Record<string, unknown>, brief: p.b === null ? null : (JSON.parse(p.b) as Record<string, unknown>), sqlite };
  };
  async function open(payload: Record<string, unknown>) {
    const r = await boot();
    const c = await r.ok<{ id: string }>('command', 'project.create', { name: 'Pref', ...payload });
    await r.ok('command', 'project.open', { id: c.id });
    return { r, id: c.id, stream: `project:${c.id}` };
  }

  it('registers the command and query on the project stream', () => {
    expect(discoverCommands().get('project.setPreferences')?.stream).toBe('project');
    expect(commandSchemas['project.setPreferences']).toBeDefined();
    expect(discoverQueries().get('project.preferences')?.stream).toBe('project');
    expect(querySchemas['project.preferences']).toBeDefined();
  });

  it('create without preferences stores every common field as default', async () => {
    const { r, id } = await open({});
    const f = row(r, id).prefs.fields;
    expect(Object.keys(f)).toHaveLength(7);
    expect(Object.values(f).every((v) => v.source === 'default')).toBe(true);
    expect(f['language']).toEqual({ value: 'English', source: 'default' });
  });

  it('create with {lengthSec: 90} marks only that field user', async () => {
    const { r, id } = await open({ preferences: { lengthSec: 90 } });
    const f = row(r, id).prefs.fields;
    expect(f['lengthSec']).toEqual({ value: 90, source: 'user' });
    expect(Object.entries(f).filter(([, v]) => v.source === 'user')).toHaveLength(1);
  });

  it('create refuses a bad preference before writing anything', async () => {
    const r = await boot();
    const res = await r.call('command', 'project.create', { name: 'Bad', preferences: { lengthSec: 'x' } });
    expect(res.ok).toBe(false);
    expect(existsSync(join(dir, 'projects', 'bad'))).toBe(false);
  });

  it('setPreferences changes only the named fields and writes aspect and language through', async () => {
    const { r, id, stream } = await open({ brief });
    await r.ok('command', 'project.setPreferences', { fields: { aspectRatio: '9:16', language: 'French' } }, stream);
    const s = row(r, id);
    expect(s.prefs.fields['aspectRatio']).toEqual({ value: '9:16', source: 'user' });
    expect(s.prefs.fields['language']).toEqual({ value: 'French', source: 'user' });
    expect(s.prefs.fields['subtitles']?.source).toBe('default');
    expect(s.brief?.['aspectRatio']).toBe('9:16');
    expect(s.settings['dialogueLanguage']).toBe('French');
    const ev = s.sqlite.prepare("SELECT type FROM event WHERE type NOT IN ('project.created') ORDER BY seq").all() as { type: string }[];
    expect(ev.filter((e) => e.type === 'project.updated').length).toBeGreaterThan(0);
    for (const t of ['job', 'attempt', 'llm_run']) expect((s.sqlite.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0);
  });

  it('refuses an unknown key, a wrong type and bad custom keys with nothing written', async () => {
    const { r, id, stream } = await open({});
    const before = JSON.stringify(row(r, id).prefs);
    for (const payload of [{ fields: { nope: 1 } }, { fields: { subtitles: 'yes' } }, { fields: { aspectRatio: '4:3' } }, { custom: [{ key: 'a', label: 'A', value: 1 }, { key: 'a', label: 'B', value: 2 }] }, { custom: [{ key: 'voice', label: 'V', value: 1 }] }]) {
      const res = await r.call('command', 'project.setPreferences', payload, stream);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.code).toBe('invalid_request');
    }
    expect(JSON.stringify(row(r, id).prefs)).toBe(before);
    const named = await r.call('command', 'project.setPreferences', { fields: { nope: 1 } }, stream);
    expect(!named.ok && named.error.message).toContain('nope');
  });

  it('project.preferences lists all seven fields with sources and the custom list', async () => {
    const { r, stream } = await open({ brief });
    await r.ok('command', 'project.setPreferences', { fields: { voice: 'warm' }, custom: [{ key: 'mood', label: 'Mood', value: 'calm' }] }, stream);
    const q = await r.ok<{ videoType: string; profile: unknown; fields: { key: string; source: string; value: unknown }[]; custom: { key: string }[] }>('query', 'project.preferences', {}, stream);
    expect(q.fields).toHaveLength(7);
    expect(q.fields.find((f) => f.key === 'voice')).toMatchObject({ value: 'warm', source: 'user' });
    expect(q.fields.find((f) => f.key === 'aspectRatio')).toMatchObject({ value: '16:9', source: 'default' });
    expect(q.custom.map((c) => c.key)).toEqual(['mood']);
    expect(q.profile).toMatchObject({ id: 'custom' });
  });
});

describe('video type (V3-T08, SL-03)', () => {
  const brief = { type: 'drama', style: 'anime', aspectRatio: '16:9', tone: ['warm'], length: 'short' };
  const stored = (r: Rig, id: string) => {
    const sqlite = r.projects.current(id)!.db.sqlite;
    const p = sqlite.prepare('SELECT video_type AS v, preferences_json AS p FROM project').get() as { v: string; p: string };
    return { type: p.v, prefs: JSON.parse(p.p) as { fields: Record<string, { value: unknown; source: string }>; profileOverrides: Record<string, unknown> }, sqlite };
  };
  async function open(payload: Record<string, unknown>) {
    const r = await boot();
    const c = await r.ok<{ id: string }>('command', 'project.create', { name: 'Type', ...payload });
    await r.ok('command', 'project.open', { id: c.id });
    return { r, id: c.id, stream: `project:${c.id}` };
  }

  it('registers setVideoType and director.profiles', () => {
    expect(discoverCommands().get('project.setVideoType')?.stream).toBe('project');
    expect(discoverQueries().get('director.profiles')?.stream).toBe('app');
  });

  it('create with music_video stores the type and profile defaults', async () => {
    const { r, id } = await open({ videoType: 'music_video' });
    const s = stored(r, id);
    expect(s.type).toBe('music_video');
    expect(s.prefs.fields['lengthSec']).toEqual({ value: 210, source: 'default' });
    expect(s.prefs.fields['trackLengthSec']).toEqual({ value: null, source: 'default' });
  });

  it('create defaults to custom', async () => {
    const { r, id } = await open({});
    expect(stored(r, id).type).toBe('custom');
  });

  it('setVideoType keeps user fields, re-defaults the rest, redoes nothing', async () => {
    const { r, id, stream } = await open({ videoType: 'short_video', brief: { ...brief, aspectRatio: '9:16' } });
    await r.ok('command', 'project.setPreferences', { fields: { lengthSec: 45, platform: 'TikTok' }, profileOverrides: { defaultLengthSec: 30 } }, stream);
    const res = await r.ok<{ invalidatedCount: number }>('command', 'project.setVideoType', { videoType: 'drama_episode' }, stream);
    expect(res.invalidatedCount).toBe(0);
    const s = stored(r, id);
    expect(s.type).toBe('drama_episode');
    expect(s.prefs.fields['lengthSec']).toEqual({ value: 45, source: 'user' });
    expect(s.prefs.fields['aspectRatio']).toEqual({ value: '16:9', source: 'default' });
    expect(s.prefs.fields['platform']).toEqual({ value: 'TikTok', source: 'user' });
    expect(s.prefs.fields['seriesTitle']).toEqual({ value: null, source: 'default' });
    expect(s.prefs.profileOverrides).toEqual({ defaultLengthSec: 30 });
    for (const t of ['job', 'attempt', 'llm_run']) expect((s.sqlite.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0);
    const q = await r.ok<{ videoType: string; fields: { key: string }[] }>('query', 'project.preferences', {}, stream);
    expect(q.videoType).toBe('drama_episode');
    expect(q.fields.map((f) => f.key)).toContain('platform');
  });

  it('setVideoType marks a confirmed scene plan needs_review and writes no job', async () => {
    const { r, id, stream } = await open({ videoType: 'short_film' });
    const sql = stored(r, id).sqlite;
    const pid = (sql.prepare('SELECT id FROM project').get() as { id: string }).id;
    sql.prepare('INSERT INTO scene (id,order_key,folder_name) VALUES (?,?,?)').run('s1', 'a', 's1');
    sql.prepare("INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES ('sr1',?,'scene','s1','plan','confirmed',1)").run(pid);
    const res = await r.ok<{ invalidatedCount: number }>('command', 'project.setVideoType', { videoType: 'drama_episode' }, stream);
    expect(res.invalidatedCount).toBe(1);
    expect(sql.prepare("SELECT status FROM stage_record WHERE id = 'sr1'").get()).toEqual({ status: 'needs_review' });
    expect((sql.prepare('SELECT count(*) AS n FROM job').get() as { n: number }).n).toBe(0);
  });

  it('the same type writes nothing', async () => {
    const { r, id, stream } = await open({ videoType: 'short_film' });
    const before = stored(r, id).sqlite.prepare('SELECT count(*) AS n FROM event').get();
    const res = await r.ok<{ invalidatedCount: number }>('command', 'project.setVideoType', { videoType: 'short_film' }, stream);
    expect(res.invalidatedCount).toBe(0);
    expect(stored(r, id).sqlite.prepare('SELECT count(*) AS n FROM event').get()).toEqual(before);
  });

  it('setPreferences applies a profile override and refuses a bad key or value', async () => {
    const { r, stream } = await open({ videoType: 'short_film' });
    await r.ok('command', 'project.setPreferences', { profileOverrides: { defaultLengthSec: 90 } }, stream);
    const q = await r.ok<{ profile: { defaultLengthSec: number } }>('query', 'project.preferences', {}, stream);
    expect(q.profile.defaultLengthSec).toBe(90);
    for (const bad of [{ nope: 1 }, { defaultLengthSec: 'x' }]) {
      const res = await r.call('command', 'project.setPreferences', { profileOverrides: bad }, stream);
      expect(res.ok).toBe(false);
    }
  });

  it('director.profiles lists the seven profiles on the app stream', async () => {
    const r = await boot();
    const q = await r.ok<{ profiles: { id: string }[] }>('query', 'director.profiles', {});
    expect(q.profiles).toHaveLength(7);
  });
});

describe('benchmark (V3-T06, SL-05)', () => {
  async function open() {
    const r = await boot();
    const c = await r.ok<{ id: string }>('command', 'project.create', { name: 'Bench' });
    await r.ok('command', 'project.open', { id: c.id });
    return { r, id: c.id, stream: `project:${c.id}` };
  }
  const col = (r: Rig, id: string) => (r.projects.current(id)!.db.sqlite.prepare('SELECT benchmark_json AS b FROM project').get() as { b: string | null }).b;

  it('registers on the project stream', () => {
    expect(discoverCommands().get('project.setBenchmark')?.stream).toBe('project');
    expect(commandSchemas['project.setBenchmark']).toBeDefined();
  });

  it('stores a trimmed note, returns it from project.preferences and emits project.updated', async () => {
    const { r, id, stream } = await open();
    await r.ok('command', 'project.setBenchmark', { learn: '  pacing  ', avoid: 'logos' }, stream);
    expect(JSON.parse(col(r, id)!)).toEqual({ learn: 'pacing', avoid: 'logos' });
    const q = await r.ok<{ benchmark: unknown }>('query', 'project.preferences', {}, stream);
    expect(q.benchmark).toEqual({ learn: 'pacing', avoid: 'logos' });
    const sqlite = r.projects.current(id)!.db.sqlite;
    const ev = sqlite.prepare("SELECT payload_json AS d FROM event WHERE type = 'project.updated'").all() as { d: string }[];
    expect(ev.some((e) => e.d.includes('benchmark'))).toBe(true);
    for (const t of ['job', 'attempt', 'llm_run']) expect((sqlite.prepare(`SELECT count(*) AS n FROM ${t}`).get() as { n: number }).n).toBe(0);
  });

  it('clears the note when both parts are empty', async () => {
    const { r, id, stream } = await open();
    await r.ok('command', 'project.setBenchmark', { learn: 'a', avoid: 'b' }, stream);
    await r.ok('command', 'project.setBenchmark', { learn: ' ', avoid: '' }, stream);
    expect(col(r, id)).toBeNull();
    const q = await r.ok<{ benchmark: unknown }>('query', 'project.preferences', {}, stream);
    expect(q.benchmark).toBeNull();
  });

  it('refuses over-length text with nothing written', async () => {
    const { r, id, stream } = await open();
    await r.ok('command', 'project.setBenchmark', { learn: 'keep', avoid: '' }, stream);
    const res = await r.call('command', 'project.setBenchmark', { learn: 'x'.repeat(2001), avoid: '' }, stream);
    expect(res.ok).toBe(false);
    expect(JSON.parse(col(r, id)!)).toEqual({ learn: 'keep', avoid: '' });
  });
});

describe('draft default (V4-T08, AS-07)', () => {
  it('registers, writes settings_json.draftDefault keeping other keys, and emits project.updated', async () => {
    expect(discoverCommands().get('project.setDraftDefault')?.stream).toBe('project');
    expect(commandSchemas['project.setDraftDefault']).toBeDefined();
    const r = await boot();
    const c = await r.ok<{ id: string }>('command', 'project.create', { name: 'Draft' });
    await r.ok('command', 'project.open', { id: c.id });
    const stream = `project:${c.id}`;
    const sqlite = r.projects.current(c.id)!.db.sqlite;
    sqlite.prepare("UPDATE project SET settings_json = '{\"timelineFps\":24}'").run();
    await r.ok('command', 'project.setDraftDefault', { draftFirst: false }, stream);
    const s = () => JSON.parse((sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string }).s) as Record<string, unknown>;
    expect(s()).toEqual({ timelineFps: 24, draftDefault: false });
    await r.ok('command', 'project.setDraftDefault', { draftFirst: true }, stream);
    expect(s().draftDefault).toBe(true);
    const ev = sqlite.prepare("SELECT payload_json AS d FROM event WHERE type = 'project.updated'").all() as { d: string }[];
    expect(ev.some((e) => e.d.includes('draftDefault'))).toBe(true);
    expect((await r.call('command', 'project.setDraftDefault', { draftFirst: 'no' }, stream)).ok).toBe(false);
  });
});

describe('carry continuity switch (V8-T04, CT-07)', () => {
  it('registers, writes settings_json.carryContinuity keeping other keys', async () => {
    expect(discoverCommands().get('project.setCarryContinuity')?.stream).toBe('project');
    expect(commandSchemas['project.setCarryContinuity']).toBeDefined();
    const r = await boot();
    const c = await r.ok<{ id: string }>('command', 'project.create', { name: 'Carry' });
    await r.ok('command', 'project.open', { id: c.id });
    const stream = `project:${c.id}`;
    const sqlite = r.projects.current(c.id)!.db.sqlite;
    sqlite.prepare("UPDATE project SET settings_json = '{\"timelineFps\":24}'").run();
    await r.ok('command', 'project.setCarryContinuity', { on: false }, stream);
    const s = () => JSON.parse((sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string }).s) as Record<string, unknown>;
    expect(s()).toEqual({ timelineFps: 24, carryContinuity: false });
    await r.ok('command', 'project.setCarryContinuity', { on: true }, stream);
    expect(s().carryContinuity).toBe(true);
    expect((await r.call('command', 'project.setCarryContinuity', { on: 'no' }, stream)).ok).toBe(false);
  });
});
