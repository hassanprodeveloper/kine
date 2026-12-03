// shot.check (V14-T10, DL-10, DL-50): the Claude pre-flight of one shot. Runs only when this command is sent (the button);
// the rule checks of `shot.preflight` stay free and automatic. The run is recorded on the shot's card node; the result is
// read with `llm.runResult {runId}`. Advice only: nothing is blocked or changed.
import { ShotCheckPayloadSchema, ShotCheckResultSchema } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { PREFLIGHT_CHECK_STEP_ID, type PreflightCheckInput } from '../../llm/steps/preflight-check';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'shot.check',
  payload: ShotCheckPayloadSchema,
  result: ShotCheckResultSchema,
  stream: 'project',
  async handle(ctx, { shotId }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const shot = sqlite
      .prepare(
        `SELECT s.spec_json, s.prompt_override, c.node_id FROM shot s
         JOIN card c ON c.shot_id = s.id AND c.kind = 'shot_video' AND c.deleted_at IS NULL WHERE s.id = ?`,
      )
      .get(shotId) as { spec_json: string; prompt_override: string | null; node_id: string } | undefined;
    if (shot === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
    let action = '';
    try {
      const a = (JSON.parse(shot.spec_json) as Record<string, unknown>)['subjectAction'];
      if (typeof a === 'string') action = a;
    } catch { /* an unreadable spec is checked as empty */ }
    const subjects = (
      sqlite
        .prepare('SELECT DISTINCT s.name FROM shot_look sl JOIN subject s ON s.id = sl.subject_id WHERE sl.shot_id = ? ORDER BY s.name')
        .all(shotId) as { name: string }[]
    ).map((r) => r.name);
    const input: PreflightCheckInput = { nodeId: shot.node_id, shotId, specJson: shot.spec_json, prompt: shot.prompt_override ?? action, subjects };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: PREFLIGHT_CHECK_STEP_ID, nodeId: shot.node_id, skillsTargetId: shotId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    if (result.runId === undefined) throw kineError('internal', 'the check run has no id', { at: ctx.now });
    return { runId: result.runId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
