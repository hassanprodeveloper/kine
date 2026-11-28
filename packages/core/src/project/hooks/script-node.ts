// Root `script` node (Q-1-48, R-P9): seeded on create and on open, idempotent through `idem_key = 'script'`.
// It starts `ready` with approval `none`: it has no work to prepare, it waits for a pasted script, so the
// relaunch rule (04 §2) must not turn it `interrupted`.
import { ensureNode } from '../../domain/node';
import { defineProjectHook } from '../hooks';

/** Root canvas position of the Script node; Idea (slice 8) sits to its left. */
export const SCRIPT_NODE_POS = { x: 0, y: 0 } as const;

export const hook = defineProjectHook({
  id: 'script-node',
  onCreate(tx, ctx) {
    seed(tx, ctx);
  },
  onOpen(tx, ctx) {
    seed(tx, ctx);
  },
});

function seed(tx: Parameters<NonNullable<ReturnType<typeof defineProjectHook>['onOpen']>>[0], ctx: Parameters<NonNullable<ReturnType<typeof defineProjectHook>['onOpen']>>[1]): void {
  ensureNode(tx, ctx, { type: 'script', canvas: 'root', refId: null, idemKey: 'script', state: 'ready', ...SCRIPT_NODE_POS });
}
