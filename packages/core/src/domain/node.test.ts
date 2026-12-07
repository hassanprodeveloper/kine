import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { NODE_STATES } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { hook as interruptStale } from '../project/hooks/interrupt-stale-nodes';
import { openProjectDb, type ProjectDb } from '../project/db';
import { ensureNode, NODE_EVENTS, transitionNode, type NodeEvent, type NodeState } from './node';

const migrations = resolve(__dirname, '../../../../migrations/project');

describe('transitionNode (04 §1)', () => {
  const allowed: Record<string, NodeState> = {
    'preparing:work_started': 'working',
    'preparing:interrupted': 'interrupted',
    'preparing:failed': 'failed',
    'working:done': 'ready',
    'working:failed': 'failed',
    'working:interrupted': 'interrupted',
    'working:paused': 'paused',
    'paused:resumed': 'working',
    'failed:retry': 'working',
    'interrupted:retry': 'working',
    'ready:regenerate': 'working',
  };

  it('covers every (state, event) pair exactly as the diagram says', () => {
    for (const from of NODE_STATES) {
      for (const ev of NODE_EVENTS) {
        const want = allowed[`${from}:${ev}`];
        const got = transitionNode(from, ev);
        if (want) expect(got, `${from} --${ev}-->`).toEqual({ ok: true, state: want });
        else expect(got, `${from} --${ev}-->`).toEqual({ ok: false, from, event: ev });
      }
    }
  });

  it('has exactly the 11 edges of the diagram', () => {
    let n = 0;
    for (const from of NODE_STATES) for (const ev of NODE_EVENTS) if (transitionNode(from, ev as NodeEvent).ok) n++;
    expect(n).toBe(11);
  });
});

describe('ensureNode (04 §2 node-first)', () => {
  let dir: string;
  let db: ProjectDb;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'kine-node-'));
    db = openProjectDb(dir, { migrationsFolder: migrations });
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const input = { type: 'script' as const, canvas: 'root', refId: null, idemKey: 'script', x: 10, y: 20 };

  it('inserts once; a duplicate idem_key returns the same node with existing:true', () => {
    const emitted: unknown[] = [];
    const ctx = { now: 99, emit: (i: unknown[]) => void emitted.push(...i) };
    const a = ensureNode({ sqlite: db.sqlite, orm: db.orm }, ctx, input);
    const b = ensureNode({ sqlite: db.sqlite, orm: db.orm }, ctx, { ...input, x: 500 });
    expect(a.existing).toBe(false);
    expect(b).toEqual({ nodeId: a.nodeId, existing: true });
    const rows = db.sqlite.prepare('SELECT * FROM node').all() as Record<string, unknown>[];
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: a.nodeId, type: 'script', canvas: 'root', idem_key: 'script', state: 'preparing', approval: 'none', x: 10, y: 20, created_at: 99, updated_at: 99 });
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ type: 'node.upserted', entityId: a.nodeId, data: { type: 'script', idem_key: 'script', state: 'preparing', x: 10, y: 20 } });
  });

  it('honours an explicit initial state', () => {
    const r = ensureNode({ sqlite: db.sqlite, orm: db.orm }, { now: 1, emit: () => [] }, { ...input, state: 'ready' });
    expect((db.sqlite.prepare('SELECT state FROM node WHERE id = ?').get(r.nodeId) as { state: string }).state).toBe('ready');
  });

  it('a node left preparing by a crash becomes interrupted on open (04 §2 relaunch)', () => {
    const tx = { sqlite: db.sqlite, orm: db.orm };
    const emitted: unknown[] = [];
    const ctx = { now: 5, emit: (i: unknown[]) => (emitted.push(...i), []) };
    const { nodeId } = ensureNode(tx, ctx, { ...input, idemKey: 'shots:s1', type: 'shots', canvas: 'root' });
    interruptStale.onOpen?.(tx, { projectId: 'p', root: dir, now: 9, emit: () => [] });
    expect(db.sqlite.prepare('SELECT state FROM node WHERE id = ?').get(nodeId)).toEqual({ state: 'interrupted' });
  });
});
