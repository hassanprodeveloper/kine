// sequence.split|update|merge|moveScene (V5-T10, SQ-02): contiguous runs, ord and status follow, nothing starts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { orderKeysBetween } from '../../domain/order-key';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-scene-'))));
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
    modules: [
      appDbModule, catalogModule, projectModule, probe,
    ],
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
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);
const msg = (r: Result) => (r.ok ? '' : r.error.message);

/** `n` scenes written the way extraction writes them, all in the implicit sequence. */
function seed(r: Rig, n: number): string[] {
  const keys = orderKeysBetween(null, null, n);
  return keys.map((k, i) => {
    const id = ulid();
    r.open.db.sqlite
      .prepare('INSERT INTO scene (id, order_key, folder_name, slugline) VALUES (?,?,?,?)')
      .run(id, k, `S${String(i + 1).padStart(3, '0')}_room`, `INT. ROOM ${i + 1}`);
    return id;
  });
}
const seqs = (r: Rig) => rows(r, 'SELECT id, ord, title, act_label AS act, summary, status FROM sequence ORDER BY ord');
const runs = (r: Rig, ids: string[]): Record<string, number[]> => {
  const out: Record<string, number[]> = {};
  for (const s of rows(r, 'SELECT id, sequence_id AS q FROM scene ORDER BY order_key') as { id: string; q: string }[]) (out[s.q] ??= []).push(ids.indexOf(s.id) + 1);
  return out;
};
const eventTypes = (r: Rig): string[] => rows(r, 'SELECT type FROM event ORDER BY seq').map((x) => x['type'] as string);

describe('sequence commands', () => {
  it('are registered with schemas', () => {
    for (const t of ['sequence.split', 'sequence.update', 'sequence.merge', 'sequence.moveScene']) {
      expect(commandSchemas[t]).toBeDefined();
    }
  });

  it('split a five-scene implicit sequence at scene 3, refuse scene 1, merge restores one', async () => {
    const r = await boot();
    const ids = seed(r, 5);
    expect(code(await r.call('sequence.split', { sceneId: ids[0], title: 'X' }))).toBe('invalid_request');
    expect(msg(await r.call('sequence.split', { sceneId: ids[0], title: 'X' }))).toMatch(/^first_scene:/);
    const { sequenceId } = await r.ok<{ sequenceId: string }>('sequence.split', { sceneId: ids[2], title: 'Act two', actLabel: 'Act 2', summary: 'Rising' });
    expect(seqs(r).map((s) => [s['id'], s['ord']])).toEqual([['implicit_sequence', 0], [sequenceId, 1]]);
    expect(runs(r, ids)).toEqual({ implicit_sequence: [1, 2], [sequenceId]: [3, 4, 5] });
    expect(seqs(r)[1]).toMatchObject({ title: 'Act two', act: 'Act 2', summary: 'Rising', status: 'draft' });
    const types = eventTypes(r);
    expect(types).toContain('sequence.upserted');
    const { intoSequenceId } = await r.ok<{ intoSequenceId: string }>('sequence.merge', { sequenceId });
    expect(intoSequenceId).toBe('implicit_sequence');
    expect(seqs(r)).toHaveLength(1);
    expect(runs(r, ids)).toEqual({ implicit_sequence: [1, 2, 3, 4, 5] });
    expect(eventTypes(r)).toContain('sequence.removed');
  });

  it('merge refuses the first sequence and unknown ids', async () => {
    const r = await boot();
    seed(r, 2);
    expect(msg(await r.call('sequence.merge', { sequenceId: 'implicit_sequence' }))).toMatch(/^first_sequence:/);
    expect(code(await r.call('sequence.merge', { sequenceId: 'nope' }))).toBe('invalid_request');
    expect(code(await r.call('sequence.split', { sceneId: ulid(), title: 'X' }))).toBe('invalid_request');
    expect(code(await r.call('sequence.update', { sequenceId: 'nope', title: 'X' }))).toBe('invalid_request');
    expect(code(await r.call('sequence.moveScene', { sceneId: ulid(), sequenceId: 'implicit_sequence' }))).toBe('invalid_request');
  });

  it('moves scene 5 into the first sequence after scene 2; runs stay contiguous; emptied sequence is deleted', async () => {
    const r = await boot();
    const ids = seed(r, 5);
    const { sequenceId } = await r.ok<{ sequenceId: string }>('sequence.split', { sceneId: ids[2], title: 'B' });
    await r.ok('sequence.moveScene', { sceneId: ids[4], sequenceId: 'implicit_sequence' });
    expect(runs(r, ids)).toEqual({ implicit_sequence: [1, 2, 5], [sequenceId]: [3, 4] });
    expect(rows(r, 'SELECT id FROM scene ORDER BY order_key').map((x) => ids.indexOf(x['id'] as string) + 1)).toEqual([1, 2, 5, 3, 4]);
    expect(eventTypes(r)).toContain('scene.reordered');
    // empty the second sequence: both its scenes go to the first
    await r.ok('sequence.moveScene', { sceneId: ids[2], sequenceId: 'implicit_sequence' });
    await r.ok('sequence.moveScene', { sceneId: ids[3], sequenceId: 'implicit_sequence' });
    expect(seqs(r).map((s) => s['id'])).toEqual(['implicit_sequence']);
    expect(runs(r, ids)).toEqual({ implicit_sequence: [1, 2, 5, 3, 4] });
  });

  it('status follows approvals after a move', async () => {
    const r = await boot();
    const ids = seed(r, 4);
    const { sequenceId } = await r.ok<{ sequenceId: string }>('sequence.split', { sceneId: ids[2], title: 'B' });
    r.open.db.sqlite.prepare('UPDATE scene SET approved_at = 1 WHERE id IN (?, ?)').run(ids[0], ids[1]);
    await r.ok('sequence.moveScene', { sceneId: ids[2], sequenceId: 'implicit_sequence' }); // draft scene joins approved run
    expect(seqs(r).find((s) => s['id'] === 'implicit_sequence')!['status']).toBe('draft');
    await r.ok('sequence.moveScene', { sceneId: ids[2], sequenceId });
    expect(seqs(r).find((s) => s['id'] === 'implicit_sequence')!['status']).toBe('approved');
  });

  it('updates title, act label (set and cleared) and summary', async () => {
    const r = await boot();
    seed(r, 2);
    await r.ok('sequence.update', { sequenceId: 'implicit_sequence', title: 'Opening', actLabel: 'Act 1', summary: 'Setup' });
    expect(seqs(r)[0]).toMatchObject({ title: 'Opening', act: 'Act 1', summary: 'Setup' });
    await r.ok('sequence.update', { sequenceId: 'implicit_sequence', actLabel: null });
    expect(seqs(r)[0]).toMatchObject({ title: 'Opening', act: null, summary: 'Setup' });
    expect(code(await r.call('sequence.update', { sequenceId: 'implicit_sequence', title: '' }))).not.toBe('ok');
  });
});
