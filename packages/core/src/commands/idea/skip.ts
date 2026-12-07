// idea.skip (V14-T05, W5): "Skip" leaves the Script node as the starting point in paste mode. The Script node is seeded `ready`
// with no version (04 §7 empty Paste state); the command only makes sure it exists and returns its id. It changes nothing else.
import { IdeaSkipPayloadSchema, IdeaSkipResultSchema } from '@kine/schema';
import { SCRIPT_NODE_POS } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { emitOpts, requireIdea } from './update';

export const command = defineCommand({
  type: 'idea.skip',
  payload: IdeaSkipPayloadSchema,
  result: IdeaSkipResultSchema,
  stream: 'project',
  handle(ctx, { ideaId }) {
    const open = openUnlockedProject(ctx);
    if (ideaId !== undefined) requireIdea(ctx, open, ideaId);
    const emit = (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitOpts(ctx));
    return open.tx((tx) => ({ scriptNodeId: ensureNode(tx, { now: ctx.now, emit }, { type: 'script', canvas: 'root', refId: null, idemKey: 'script', state: 'ready', ...SCRIPT_NODE_POS }).nodeId }));
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
