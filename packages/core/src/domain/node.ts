// Node state machine (04 §1) and the node-first insert (04 §2). Pure: no clock, no I/O but the tx given.
import { ulid } from 'ulid';
import type { NODE_TYPES, NODE_STATES } from '@kine/schema';
import type { EmitInput } from '../events/log';
import type { ProjectTx } from '../project/hooks';

export type NodeState = (typeof NODE_STATES)[number];
export type NodeType = (typeof NODE_TYPES)[number];

/** Events of the 04 §1 diagram, named after the edge labels. */
export const NODE_EVENTS = [
  'work_started',
  'done',
  'failed',
  'interrupted',
  'paused',
  'resumed',
  'retry',
  'regenerate',
] as const;
export type NodeEvent = (typeof NODE_EVENTS)[number];

export type NodeTransition = { ok: true; state: NodeState } | { ok: false; from: NodeState; event: NodeEvent };

const TABLE: { [S in NodeState]: Partial<Record<NodeEvent, NodeState>> } = {
  preparing: { work_started: 'working', interrupted: 'interrupted', failed: 'failed' },
  working: { done: 'ready', failed: 'failed', interrupted: 'interrupted', paused: 'paused' },
  paused: { resumed: 'working' },
  failed: { retry: 'working' },
  interrupted: { retry: 'working' },
  ready: { regenerate: 'working' },
};

/** `transition(state, event) -> state | Error` (04 intro), as a result value instead of a throw. */
export function transitionNode(state: NodeState, event: NodeEvent): NodeTransition {
  const to = TABLE[state][event];
  return to === undefined ? { ok: false, from: state, event } : { ok: true, state: to };
}

export interface EnsureNodeInput {
  type: NodeType;
  canvas: string;
  refId: string | null;
  idemKey: string;
  x: number;
  y: number;
  /** New rows start `preparing` (04 §1) unless the node has no work to prepare. */
  state?: NodeState;
}

export interface EnsureNodeCtx {
  now: number;
  /** Persists in the caller's transaction and stages the events (EventLog.emit). */
  emit(inputs: EmitInput[]): unknown;
}

/** Insert the node unless its `idem_key` exists (UNIQUE); the caller schedules work after commit. */
export function ensureNode(tx: ProjectTx, ctx: EnsureNodeCtx, input: EnsureNodeInput): { nodeId: string; existing: boolean } {
  const found = tx.sqlite.prepare('SELECT id FROM node WHERE idem_key = ?').get(input.idemKey) as { id: string } | undefined;
  if (found) return { nodeId: found.id, existing: true };
  const id = ulid();
  const state = input.state ?? 'preparing';
  tx.sqlite
    .prepare(
      `INSERT INTO node (id, type, canvas, ref_id, idem_key, state, approval, x, y, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'none', ?, ?, ?, ?)`,
    )
    .run(id, input.type, input.canvas, input.refId, input.idemKey, state, input.x, input.y, ctx.now, ctx.now);
  ctx.emit([
    {
      type: 'node.upserted',
      entityId: id,
      data: {
        type: input.type,
        canvas: input.canvas,
        ref_id: input.refId,
        idem_key: input.idemKey,
        state,
        state_reason: null,
        approval: 'none',
        x: input.x,
        y: input.y,
        created_at: ctx.now,
        updated_at: ctx.now,
      },
    },
  ]);
  return { nodeId: id, existing: false };
}
