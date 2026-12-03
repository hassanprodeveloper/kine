// idea.expand (V14-T05, DL-50: runs only on press): one `idea.expand` run over the premise; logline, synopsis and acts are
// stored from the validated output. The Idea node exists before the run (created by `idea.update`). A failed run stores nothing.
import { IdeaExpandPayloadSchema, IdeaResultSchema, type IdeaExpandInput, type IdeaExpandOutput } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { IDEA_EXPAND_STEP_ID } from '../../llm/steps/idea-expand';
import { writeProjectSelection } from '../../skills/selection';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { emitOpts, premiseOf, requireIdea } from './update';

export const command = defineCommand({
  type: 'idea.expand',
  payload: IdeaExpandPayloadSchema,
  result: IdeaResultSchema,
  stream: 'project',
  async handle(ctx, { ideaId, skills }) {
    const open = openUnlockedProject(ctx);
    const row = requireIdea(ctx, open, ideaId);
    if (row.premise.trim() === '') throw kineError('invalid_request', 'write the premise first', { at: ctx.now });
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    if (skills !== undefined) writeProjectSelection(open.db, row.node_id, IDEA_EXPAND_STEP_ID, skills);
    const input: IdeaExpandInput = { nodeId: row.node_id, ideaId, premise: premiseOf(row), skills: skills ?? [] };
    const opts = emitOpts(ctx);
    const result = await ctx.engine.get('llmRunner').runStep<IdeaExpandOutput>({ project: open, ...opts }, { stepId: IDEA_EXPAND_STEP_ID, nodeId: row.node_id, input });
    if (!result.ok) throw new KineErrorException(result.error);
    return { ideaId, nodeId: row.node_id };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
