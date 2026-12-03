// take.contentRewrite (V14-T10, 09 error taxonomy): after a take failed `content_rejected`, Claude proposes a rewritten spec
// and prompt (`content.rewrite`). Nothing is saved, no take, attempt or job is created: the user edits or accepts the
// proposal (`shot.update`) and presses Generate. The result is read with `llm.runResult {runId}`.
import { KineErrorSchema, TakeContentRewritePayloadSchema, TakeContentRewriteResultSchema } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { CONTENT_REWRITE_STEP_ID, type ContentRewriteInput } from '../../llm/steps/content-rewrite';
import { scrubText } from '../../queries/take-detail';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'take.contentRewrite',
  payload: TakeContentRewritePayloadSchema,
  result: TakeContentRewriteResultSchema,
  stream: 'project',
  async handle(ctx, { takeId }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const take = sqlite
      .prepare(
        `SELECT t.id, c.node_id, s.spec_json, s.prompt_override FROM take t JOIN card c ON c.id = t.card_id
         LEFT JOIN shot s ON s.id = c.shot_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
      )
      .get(takeId) as { id: string; node_id: string; spec_json: string | null; prompt_override: string | null } | undefined;
    if (take === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    if (take.spec_json === null) throw kineError('invalid_request', `take ${takeId} does not belong to a shot`, { at: ctx.now });
    const last = sqlite.prepare("SELECT error_json FROM attempt WHERE take_id = ? AND state = 'failed' ORDER BY number DESC LIMIT 1").get(takeId) as { error_json: string | null } | undefined;
    let rejection: string | null = null;
    try {
      const err = last?.error_json == null ? null : KineErrorSchema.safeParse(JSON.parse(last.error_json));
      if (err?.success === true && err.data.code === 'content_rejected') rejection = err.data.providerMessage ?? err.data.message;
    } catch { /* an unreadable error is not a content rejection */ }
    if (rejection === null) throw kineError('invalid_request', `take ${takeId} did not fail with content_rejected`, { at: ctx.now });
    let action = '';
    try {
      const a = (JSON.parse(take.spec_json) as Record<string, unknown>)['subjectAction'];
      if (typeof a === 'string') action = a;
    } catch { /* empty */ }
    const input: ContentRewriteInput = { nodeId: take.node_id, specJson: take.spec_json, prompt: take.prompt_override ?? action, rejection: scrubText(rejection, [open.root]) };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: CONTENT_REWRITE_STEP_ID, nodeId: take.node_id, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    if (result.runId === undefined) throw kineError('internal', 'the rewrite run has no id', { at: ctx.now });
    return { runId: result.runId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
