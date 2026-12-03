// 04 §2 "Relaunch": on project open, `preparing`/`working` nodes whose LLM run has no live process
// become `interrupted`. A project is only opened by a fresh engine session (an already-open project
// returns early without hooks), so no run can be live at this point: every such node is stale.
import { defineProjectHook } from '../hooks';

export const hook = defineProjectHook({
  id: 'interrupt-stale-nodes',
  onOpen(tx, ctx) {
    const stale = tx.sqlite
      .prepare("SELECT id FROM node WHERE state IN ('preparing', 'working') ORDER BY created_at, id")
      .all() as { id: string }[];
    if (stale.length === 0) return;
    const reason = { code: 'interrupted', message: 'Interrupted: Kine was closed before the work finished', retryable: true };
    const update = tx.sqlite.prepare(
      "UPDATE node SET state = 'interrupted', state_reason_json = ?, updated_at = ? WHERE id = ?",
    );
    for (const { id } of stale) update.run(JSON.stringify(reason), ctx.now, id);
    ctx.emit(
      stale.map(({ id }) => ({
        type: 'node.upserted' as const,
        entityId: id,
        data: { state: 'interrupted' as const, state_reason: reason, updated_at: ctx.now },
      })),
    );
  },
});
