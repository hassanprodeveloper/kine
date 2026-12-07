// take.writeEndState (V8-T11, DL-119, DL-50): Claude reads the take's last frame and writes its end state (source `claude`).
// Runs only on the user's press and replaces an existing end state. No job, attempt or take is created.
import { TakeWriteEndStatePayloadSchema, TakeWriteEndStateResultSchema, type TakeEndState } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { lastFrameRelPath } from '../../media/last-frame';
import { TAKE_END_STATE_STEP_ID, type TakeEndStateInput } from '../../llm/steps/take-end-state';
import { shotFormatContext } from '../../prompt/context';
import { resolveVideoModelFor } from '../../domain/video-model';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { carryContinuityOn, invalidateForChain } from '../../stages/invalidate';

interface Row { card_kind: string; shot_id: string | null; node_id: string; model_id: string | null; rel_path: string | null; kind: string | null }

export const command = defineCommand({
  type: 'take.writeEndState',
  payload: TakeWriteEndStatePayloadSchema,
  result: TakeWriteEndStateResultSchema,
  stream: 'project',
  async handle(ctx, { takeId }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const row = sqlite
      .prepare(
        `SELECT c.kind AS card_kind, c.shot_id, c.node_id, t.model_id, a.rel_path, a.kind FROM take t JOIN card c ON c.id = t.card_id
         LEFT JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
         WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
      )
      .get(takeId) as Row | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    if (row.card_kind !== 'shot_video' || row.shot_id === null) throw kineError('invalid_request', `not_shot_video: take ${takeId} is not a shot video take`, { at: ctx.now });
    const frameRel = row.rel_path === null || row.kind !== 'video' ? null : lastFrameRelPath(row.rel_path);
    const frame = frameRel === null
      ? undefined
      : (sqlite
          .prepare("SELECT k.rel_path FROM asset k JOIN asset v ON v.id = k.parent_asset_id JOIN take t ON t.output_asset_id = v.id WHERE t.id = ? AND k.role = 'keyframe' AND k.state = 'ready' AND k.rel_path = ?")
          .get(takeId, frameRel) as { rel_path: string } | undefined);
    if (frame === undefined) throw kineError('invalid_request', `no_last_frame: take ${takeId} has no ready last frame`, { at: ctx.now });

    const manifest = (row.model_id === null ? undefined : ctx.engine.get('catalog').get(row.model_id)) ?? resolveVideoModelFor(ctx.engine, sqlite, row.model_id);
    const built = shotFormatContext(sqlite, row.shot_id, manifest);
    if (built === null) throw kineError('invalid_request', `unknown shot ${row.shot_id}`, { at: ctx.now });
    const subjectNames = (sqlite.prepare('SELECT s.name FROM shot_look sl JOIN subject s ON s.id = sl.subject_id WHERE sl.shot_id = ? ORDER BY s.name').all(row.shot_id) as { name: string }[]).map((r) => r.name);
    const input: TakeEndStateInput = {
      nodeId: row.node_id,
      lastFrameRelPath: frame.rel_path,
      subjectAction: built.spec.subjectAction,
      lastCutAction: built.cuts.length === 0 ? null : built.cuts[built.cuts.length - 1]!.action,
      subjectNames,
    };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: TAKE_END_STATE_STEP_ID, nodeId: input.nodeId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const endState = (result.output as { endState: Omit<TakeEndState, 'source'> }).endState;
    const value: TakeEndState = { ...endState, source: 'claude' };
    return open.tx((tx) => {
      tx.sqlite.prepare('UPDATE take SET end_state_json = ? WHERE id = ?').run(JSON.stringify(value), takeId);
      open.events.emit([{ type: 'take.upserted' as const, entityId: takeId, data: { end_state_json: JSON.stringify(value) } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      const takeRow = tx.sqlite.prepare('SELECT approved_at FROM take WHERE id = ?').get(takeId) as { approved_at: number | null };
      if (takeRow.approved_at !== null && ctx.projectId !== undefined && carryContinuityOn(tx.sqlite)) {
        const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
        invalidateForChain(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, row.shot_id!, { chain: false, continuity: true });
      }
      return { takeId, endState };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
