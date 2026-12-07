// studio.generate (16 §6, H7): the history card, its takes and attempts commit first; refinement runs after the result is
// returned, then the tracker takes over. Prompt and references are the renderer's draft and are not touched here (H7).
import { StudioGeneratePayloadSchema, StudioGenerateResultSchema, type StudioRefinePromptInput } from '@kine/schema';
import { kineError } from '../../errors';
import { STUDIO_REFINE_PROMPT_STEP_ID } from '../../llm/steps/studio-refine-prompt';
import { submitStudio, type RunRefine } from '../../studio/submit';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'studio.generate',
  payload: StudioGeneratePayloadSchema,
  result: StudioGenerateResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    const manifest = ctx.engine.get('catalog').get(payload.modelId);
    if (manifest === undefined) throw kineError('model_unavailable', `unknown model ${payload.modelId}`, { at: ctx.now });
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const runRefine: RunRefine | undefined = ctx.engine.has('llmRunner')
      ? (input: StudioRefinePromptInput) =>
          ctx.engine.get('llmRunner').runStep({ project: open, ...emitCtx }, { stepId: STUDIO_REFINE_PROMPT_STEP_ID, nodeId: input.nodeId, input }) as ReturnType<RunRefine>
      : undefined;
    const { submissionId, takeIds } = submitStudio({ open, manifest, payload, now: ctx.now, emitCtx, ...(runRefine === undefined ? {} : { runRefine }) });
    return { submissionId, takeIds };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
