// shot.setCuts (03 §3, DL-105, DL-V7-T11): replaces all cuts of one shot in one transaction. The cuts tile the duration; the shot's
// duration is the last `endSec`, checked against its model as shot.update does. A one-cut shot keeps its spec in step.
import { cutsTilingProblem, ShotSetCutsPayloadSchema, ShotSetCutsResultSchema, type ShotCut } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { resolveVideoModelFor } from '../../domain/video-model';
import { readCuts, writeCuts } from '../../domain/shot-cuts';
import { moveStage } from '../../stages/repo';
import { recordInverse } from '../../history/stack';
import { checkDurationFor } from './update';

interface Row { model_id: string | null; spec_json: string; duration_sec: number }

export const command = defineCommand({
  type: 'shot.setCuts',
  payload: ShotSetCutsPayloadSchema,
  result: ShotSetCutsResultSchema,
  stream: 'project',
  handle(ctx, { shotId, cuts: input }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT model_id, spec_json, duration_sec FROM shot WHERE id = ?').get(shotId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
      const cuts: ShotCut[] = input.map((c) => ({ ...c }));
      const problem = cutsTilingProblem(cuts);
      if (problem !== null) throw kineError('invalid_request', `cuts_tiling: ${problem}`, { at: ctx.now });
      const durationSec = cuts[cuts.length - 1]!.endSec;
      checkDurationFor(ctx, resolveVideoModelFor(ctx.engine, tx.sqlite, row.model_id), durationSec);

      const previous = readCuts(tx.sqlite, shotId) ?? [];
      writeCuts(tx, shotId, cuts);
      const data: Record<string, unknown> = { duration_sec: durationSec };
      let specJson = row.spec_json;
      if (cuts.length === 1) {
        const c = cuts[0]!;
        let spec: Record<string, unknown>;
        try { spec = JSON.parse(row.spec_json) as Record<string, unknown>; } catch { spec = {}; }
        Object.assign(spec, { subjectAction: c.action, shotSize: c.framing, cameraAngle: c.angle, cameraMovement: c.move, durationSec });
        specJson = JSON.stringify(spec);
        data['spec'] = spec;
      }
      tx.sqlite.prepare('UPDATE shot SET duration_sec = ?, spec_json = ? WHERE id = ?').run(durationSec, specJson, shotId);
      recordInverse(
        open,
        'shot.setCuts',
        { type: 'shot.setCuts', payload: { shotId, cuts: previous } },
        { type: 'shot.setCuts', payload: { shotId, cuts } },
      );
      const emitOpts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      open.events.emit([{ type: 'shot.upserted', entityId: shotId, data }], emitOpts);
      if (ctx.projectId !== undefined) {
        const rec = tx.sqlite.prepare("SELECT status FROM stage_record WHERE subject_type = 'shot' AND subject_id = ? AND stage = 'shot'").get(shotId) as { status: string } | undefined;
        if (rec !== undefined && ['draft', 'awaiting_confirmation', 'confirmed'].includes(rec.status)) {
          const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitOpts) };
          moveStage(tx.orm, env, { subjectType: 'shot', subjectId: shotId, stage: 'shot', status: 'needs_review', reason: 'invalidated', eventReason: 'invalidated' });
        }
      }
      return { shotId, durationSec };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
