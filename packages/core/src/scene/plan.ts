// Scene plan reads and the shared store (V6-T02, spec 02 §scene, 04 §scene bible and plan stages).
import { ScenePlanSchema, type ScenePlan, type StageStatus } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import { kineError } from '../errors';
import type { ProjectTx } from '../project/hooks';
import { invalidateDownstream } from '../stages/invalidate';
import { moveStage, type StageEmit } from '../stages/repo';

/** The stored plan of a scene; null when the scene is unknown or has none. */
export function readPlan(sqlite: SqliteDb, sceneId: string): ScenePlan | null {
  const row = sqlite.prepare('SELECT plan_json AS j FROM scene WHERE id = ?').get(sceneId) as { j: string | null } | undefined;
  return row?.j == null ? null : ScenePlanSchema.parse(JSON.parse(row.j));
}

/** Status of the `scene:plan` row; null without one. */
export function readPlanStage(sqlite: SqliteDb, sceneId: string): StageStatus | null {
  const row = sqlite.prepare("SELECT status FROM stage_record WHERE subject_type = 'scene' AND subject_id = ? AND stage = 'plan'").get(sceneId) as { status: StageStatus } | undefined;
  return row?.status ?? null;
}

export interface PlanEnv {
  projectId: string;
  now: number;
  emit: StageEmit;
}

/**
 * Stores the plan inside the caller's transaction (shared by `scene.setPlan` and `scene.writePlan`): `scene:plan` → `awaiting_confirmation`;
 * when the previous row was `confirmed` the shots of the scene with results become `needs_review`. Emits `scene.upserted` and `stage.updated`.
 */
export function writePlan(tx: ProjectTx, env: PlanEnv, sceneId: string, plan: ScenePlan): void {
  if (tx.sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: env.now });
  const wasConfirmed = readPlanStage(tx.sqlite, sceneId) === 'confirmed';
  tx.sqlite.prepare('UPDATE scene SET plan_json = ? WHERE id = ?').run(JSON.stringify(plan), sceneId);
  env.emit([{ type: 'scene.upserted', entityId: sceneId, data: {} }]);
  moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sceneId, stage: 'plan', status: 'awaiting_confirmation', eventReason: 'user' });
  if (wasConfirmed) invalidateDownstream(tx.orm, env, { subjectType: 'scene', stage: 'plan' }, sceneId);
}
