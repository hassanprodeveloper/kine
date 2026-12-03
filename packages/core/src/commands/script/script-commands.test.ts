// script.paste / edit / approve (Task 1.20): atomic script/vNNN.md, the 04 §7 lock, node-first scenes node.
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, querySchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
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
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-script-'))));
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
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
const file = (r: Rig, n: string) => readFileSync(join(r.open.root, 'script', n), 'utf8');
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);

describe('script commands', () => {
  it('are registered on the project stream with schemas', () => {
    for (const t of ['script.paste', 'script.edit', 'script.approve']) {
      expect(discoverCommands().get(t)?.stream).toBe('project');
      expect(commandSchemas[t]).toBeDefined();
    }
    expect(querySchemas['script.versions']).toBeDefined();
  });

  it('paste twice writes v001 and v002 atomically with their sha256', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string; version: number }>('script.paste', { text: 'INT. ROOM - DAY' });
    const b = await r.ok<{ versionId: string; version: number }>('script.paste', { text: 'EXT. ROOF - NIGHT' });
    expect([a.version, b.version]).toEqual([1, 2]);
    expect(file(r, 'v001.md')).toBe('INT. ROOM - DAY');
    expect(file(r, 'v002.md')).toBe('EXT. ROOF - NIGHT');
    expect(rows(r, 'SELECT * FROM script_version ORDER BY version')).toEqual([
      expect.objectContaining({ id: a.versionId, version: 1, source: 'pasted', rel_path: 'script/v001.md', sha256: sha('INT. ROOM - DAY'), approved_at: null }),
      expect.objectContaining({ id: b.versionId, version: 2, source: 'pasted', rel_path: 'script/v002.md', sha256: sha('EXT. ROOF - NIGHT') }),
    ]);
    expect(readdirSync(join(r.open.root, 'tmp'))).toEqual([]);
  });

  it('edit adds v003 with source edited', async () => {
    const r = await boot();
    await r.ok('script.paste', { text: 'one' });
    await r.ok('script.paste', { text: 'two' });
    const e = await r.ok<{ version: number }>('script.edit', { text: 'three' });
    expect(e.version).toBe(3);
    expect(rows(r, 'SELECT source, rel_path FROM script_version WHERE version = 3')).toEqual([{ source: 'edited', rel_path: 'script/v003.md' }]);
    expect(file(r, 'v003.md')).toBe('three');
    expect(rows(r, "SELECT status FROM stage_record WHERE stage = 'script'")).toEqual([{ status: 'draft' }]);
  });

  it('rejects empty and over-4MB text', async () => {
    const r = await boot();
    expect(code(await r.call('script.paste', { text: '   ' }))).toBe('invalid_request');
    expect(code(await r.call('script.paste', { text: 'é'.repeat(2 * 1024 * 1024 + 1) }))).toBe('invalid_request');
    expect(rows(r, 'SELECT * FROM script_version')).toEqual([]);
  });

  it('approve locks the version, sets the project lock, approval locked and a preparing scenes node', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'story' });
    const out = await r.ok<{ scenesNodeId: string; existing: boolean }>('script.approve', { versionId: a.versionId });
    expect(out.existing).toBe(false);
    expect(rows(r, 'SELECT approved_at FROM script_version')).toEqual([{ approved_at: 5000 }]);
    expect(rows(r, 'SELECT script_locked_version_id AS v FROM project')).toEqual([{ v: a.versionId }]);
    expect(rows(r, "SELECT approval, state FROM node WHERE type = 'script'")).toEqual([{ approval: 'locked', state: 'ready' }]);
    expect(rows(r, "SELECT id, idem_key, state, approval, canvas FROM node WHERE type = 'scenes'")).toEqual([
      { id: out.scenesNodeId, idem_key: `scenes:${a.versionId}`, state: 'preparing', approval: 'none', canvas: 'root' },
    ]);
    const types = rows(r, 'SELECT type FROM event ORDER BY seq').map((e) => e.type);
    expect(types).toContain('script.version.added');
    expect(types).toContain('script.approved');
  });

  it('double approve yields one scenes node (existing: true)', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'story' });
    const first = await r.ok<{ scenesNodeId: string }>('script.approve', { versionId: a.versionId });
    const second = await r.ok<{ scenesNodeId: string; existing: boolean }>('script.approve', { versionId: a.versionId });
    expect(second).toEqual({ scenesNodeId: first.scenesNodeId, existing: true });
    expect(rows(r, "SELECT id FROM node WHERE type = 'scenes'")).toHaveLength(1);
  });

  it('paste, edit and approving another version are rejected locked after approval', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'story' });
    await r.ok('script.approve', { versionId: a.versionId });
    expect(code(await r.call('script.paste', { text: 'x' }))).toBe('locked');
    expect(code(await r.call('script.edit', { text: 'x' }))).toBe('locked');
    expect(code(await r.call('script.approve', { versionId: ulid() }))).toBe('locked');
    expect(rows(r, 'SELECT * FROM script_version')).toHaveLength(1);
  });

  it('approve of an unknown version is invalid_request', async () => {
    const r = await boot();
    expect(code(await r.call('script.approve', { versionId: ulid() }))).toBe('invalid_request');
  });

  it('script.versions gives text only for the latest, the approved and the requested version', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'first' });
    const b = await r.ok<{ versionId: string }>('script.paste', { text: 'second' });
    await r.ok('script.edit', { text: 'third' });
    type Entry = { id: string; version: number; source: string; sha256: string; createdAt: number; approvedAt: number | null; text?: string };
    const list = await r.query<Entry[]>('script.versions', {});
    expect(list.map((e) => [e.version, e.text])).toEqual([[1, undefined], [2, undefined], [3, 'third']]);
    expect(list[0]).toEqual({ id: a.versionId, version: 1, source: 'pasted', sha256: sha('first'), createdAt: 5000, approvedAt: null });
    expect(list[2]).toMatchObject({ source: 'edited' });
    const asked = await r.query<Entry[]>('script.versions', { versionId: b.versionId });
    expect(asked.map((e) => e.text)).toEqual([undefined, 'second', 'third']);
    const bad = await (async () => { try { await r.query('script.versions', { versionId: ulid() }); return 'ok'; } catch (e) { return String(e); } })();
    expect(bad).toContain('invalid_request');
  });

  it('script.versions includes the approved version text', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'first' });
    await r.ok('script.approve', { versionId: a.versionId });
    const list = await r.query<{ text?: string; approvedAt: number | null }[]>('script.versions', {});
    expect(list).toEqual([expect.objectContaining({ text: 'first', approvedAt: 5000 })]);
  });

  it('a repeat approve emits nothing and approve without a script node is invalid_request', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'story' });
    await r.ok('script.approve', { versionId: a.versionId });
    const count = () => rows(r, "SELECT seq FROM event WHERE type = 'script.approved'").length;
    expect(count()).toBe(1);
    await r.ok('script.approve', { versionId: a.versionId });
    expect(count()).toBe(1);
    // locked, same version, scenes node gone: recreate it without announcing the approval again
    r.open.db.sqlite.prepare("DELETE FROM node WHERE type = 'scenes'").run();
    const again = await r.ok<{ existing: boolean }>('script.approve', { versionId: a.versionId });
    expect(again.existing).toBe(false);
    expect(count()).toBe(1);
    const r2 = await boot('NoNode');
    const p = await r2.ok<{ versionId: string }>('script.paste', { text: 'x' });
    r2.open.db.sqlite.prepare("DELETE FROM node WHERE type = 'script'").run();
    expect(code(await r2.call('script.approve', { versionId: p.versionId }))).toBe('invalid_request');
  });

  it('duplicate (DL-69): n+1 unapproved and current, the old version stays approved, approving n+1 adds a second Scenes node', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'story' });
    const first = await r.ok<{ scenesNodeId: string }>('script.approve', { versionId: a.versionId });
    const d = await r.ok<{ versionId: string }>('script.duplicate', { versionId: a.versionId });
    expect(d.versionId).not.toBe(a.versionId);
    expect(rows(r, 'SELECT version, approved_at, rel_path FROM script_version ORDER BY version')).toEqual([
      { version: 1, approved_at: 5000, rel_path: 'script/v001.md' },
      { version: 2, approved_at: null, rel_path: 'script/v002.md' },
    ]);
    expect(file(r, 'v002.md')).toBe('story');
    expect(rows(r, 'SELECT script_current_version_id AS c, script_locked_version_id AS l FROM project')).toEqual([{ c: d.versionId, l: null }]);
    expect(rows(r, "SELECT approval FROM node WHERE type = 'script'")).toEqual([{ approval: 'none' }]);
    // the new version is editable again
    const e = await r.ok<{ versionId: string; version: number }>('script.edit', { text: 'story 2' });
    expect(e.version).toBe(3);
    const ap = await r.ok<{ scenesNodeId: string; existing: boolean }>('script.approve', { versionId: e.versionId });
    expect(ap.existing).toBe(false);
    expect(ap.scenesNodeId).not.toBe(first.scenesNodeId);
    expect(rows(r, "SELECT idem_key FROM node WHERE type = 'scenes' ORDER BY idem_key")).toHaveLength(2);
    expect(rows(r, 'SELECT script_current_version_id AS c, script_locked_version_id AS l FROM project')).toEqual([{ c: e.versionId, l: e.versionId }]);
  });

  it('duplicate rejects an unapproved or unknown version', async () => {
    const r = await boot();
    const a = await r.ok<{ versionId: string }>('script.paste', { text: 'story' });
    expect(code(await r.call('script.duplicate', { versionId: a.versionId }))).toBe('invalid_request');
    expect(code(await r.call('script.duplicate', { versionId: ulid() }))).toBe('invalid_request');
  });

});
