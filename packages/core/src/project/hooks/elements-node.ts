// Elements node (DL-70): every open makes sure a project with a live subject has its one Elements node.
import { ensureElementsNode } from '../../domain/subjects';
import { defineProjectHook } from '../hooks';

export const hook = defineProjectHook({
  id: 'elements-node',
  onOpen(tx, ctx) {
    const live = tx.sqlite.prepare('SELECT 1 AS x FROM subject WHERE deleted_at IS NULL LIMIT 1').get();
    if (live !== undefined) ensureElementsNode(tx, ctx);
  },
});
