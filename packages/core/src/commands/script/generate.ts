// script.generate (V14-T05, 03 §3; the step is `script.write`): one run from the idea, saved as a NEW `script_version`
// (source `generated`). Every run adds a version; the current text is never overwritten. DL-50: only on press.
import { ScriptGeneratePayloadSchema, ScriptGenerateResultSchema, type ScriptWriteInput, type ScriptWriteOutput } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { SCRIPT_WRITE_STEP_ID } from '../../llm/steps/script-write';
import { writeProjectSelection } from '../../skills/selection';
import { defineCommand } from '../define';
import { emitOpts, premiseOf, requireIdea } from '../idea/update';
import { openUnlockedProject, saveScriptVersion } from './paste';

export const command = defineCommand({
  type: 'script.generate',
  payload: ScriptGeneratePayloadSchema,
  result: ScriptGenerateResultSchema,
  stream: 'project',
  async handle(ctx, { ideaId, skills }) {
    const open = openUnlockedProject(ctx);
    const row = requireIdea(ctx, open, ideaId);
    if (row.premise.trim() === '') throw kineError('invalid_request', 'write the premise first', { at: ctx.now });
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    if (skills !== undefined) writeProjectSelection(open.db, row.node_id, SCRIPT_WRITE_STEP_ID, skills);
    const acts = row.acts_json === null ? [] : (JSON.parse(row.acts_json) as ScriptWriteInput['acts']);
    const input: ScriptWriteInput = { nodeId: row.node_id, ideaId, premise: premiseOf(row), logline: row.logline, synopsis: row.synopsis, acts, skills: skills ?? [] };
    const result = await ctx.engine.get('llmRunner').runStep<ScriptWriteOutput>({ project: open, ...emitOpts(ctx) }, { stepId: SCRIPT_WRITE_STEP_ID, nodeId: row.node_id, input });
    if (!result.ok) throw new KineErrorException(result.error);
    const saved = saveScriptVersion(ctx, result.output.markdown, 'generated');
    if (result.runId !== undefined) open.db.sqlite.prepare('UPDATE script_version SET llm_run_id = ? WHERE id = ?').run(result.runId, saved.versionId);
    return { versionId: saved.versionId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
