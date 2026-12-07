import { NodeRetryPayloadSchema, NodeRetryResultSchema } from '@kine/schema';
import { resolveVideoModelOrNull } from '../../domain/video-model';
import { kineError } from '../../errors';
import { discoverNodeWork } from '../../node-work/registry';
import { defineCommand } from '../define';

const starters = discoverNodeWork();

/**
 * `node.retry {id}` (03 §3, 04 §1, Q-1-111): a `failed` or `interrupted` node starts its work again through the
 * per-type starter in `core/node-work/<type>.ts`. The command answers at once; the runner moves the node to
 * `working` and the outcome arrives as events. LLM work is never retried automatically (04 §1): this is the user's act.
 */
export const command = defineCommand({
  type: 'node.retry',
  payload: NodeRetryPayloadSchema,
  result: NodeRetryResultSchema,
  stream: 'project',
  handle(ctx, { id }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    if (open.readOnly) throw kineError('locked', 'This film is read-only', { at: ctx.now });
    const node = open.db.sqlite.prepare('SELECT id, type, state, idem_key AS idemKey FROM node WHERE id = ?').get(id) as
      | { id: string; type: string; state: string; idemKey: string }
      | undefined;
    if (node === undefined) throw kineError('invalid_request', `unknown node ${id}`, { at: ctx.now });
    if (node.state !== 'failed' && node.state !== 'interrupted') {
      throw kineError('invalid_request', `node ${id} is ${node.state}: only a failed or interrupted node can be retried`, { at: ctx.now });
    }
    const starter = starters.get(node.type);
    if (starter === undefined) throw kineError('invalid_request', `a ${node.type} node has no work to retry`, { at: ctx.now });
    // Preflight errors (an unreadable script file) reach the caller and leave the node as it was, still retryable.
    const work = starter.prepare({
      project: open,
      runner: ctx.engine.get('llmRunner'),
      node: { id: node.id, type: node.type, idemKey: node.idemKey },
      models: () => resolveVideoModelOrNull(ctx.engine, open.db.sqlite),
      now: () => ctx.engine.now(),
      ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
      clientId: ctx.client.id,
    });
    // The run is not awaited: the runner records every outcome on the run row and the node.
    void work().catch(() => undefined);
    return { id };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
