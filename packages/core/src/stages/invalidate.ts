// Invalidation engine (V2-T03, ST-03, DL-109): marks dependents `needs_review`. Never deletes, never starts work, never calls a command.
import { and, eq, inArray, or } from 'drizzle-orm';
import { type StageRecord } from '@kine/schema';
import type { ProjectOrm } from '../project/db';
import { look, scene, shot, shotLook, stageRecord } from '../project/schema';
import { moveStage, type StageEmit } from './repo';
import { DIRECTOR_PLAN_STAGES, downstreamStages, type StageRef } from './graph';

export type { StageEmit } from './repo';

export interface InvalidateEnv {
  projectId: string;
  now: number;
  emit: StageEmit;
}

/** Statuses that hold results a change can outdate; `generating`, `failed`, `skipped` and `needs_review` are left alone (idempotent). */
const HAS_RESULTS: StageRecord['status'][] = ['draft', 'awaiting_confirmation', 'confirmed'];

interface Target {
  subjectType: StageRecord['subjectType'];
  subjectIds: string[] | 'all';
  stage: string;
}

function mark(db: ProjectOrm, env: InvalidateEnv, targets: Target[], reason: 'invalidated' | 'reopened' = 'invalidated'): number {
  let count = 0;
  for (const t of targets) {
    if (t.subjectIds !== 'all' && t.subjectIds.length === 0) continue;
    const where = [eq(stageRecord.projectId, env.projectId), eq(stageRecord.subjectType, t.subjectType), eq(stageRecord.stage, t.stage), inArray(stageRecord.status, HAS_RESULTS)];
    if (t.subjectIds !== 'all') where.push(inArray(stageRecord.subjectId, t.subjectIds));
    const rows = db.select().from(stageRecord).where(and(...where)).all();
    for (const r of rows) {
      moveStage(db, env, { subjectType: t.subjectType, subjectId: r.subjectId, stage: r.stage, status: 'needs_review', reason, eventReason: reason });
      count += 1;
    }
  }
  return count;
}

const sceneIds = (db: ProjectOrm): string[] => db.select({ id: scene.id }).from(scene).all().map((r) => r.id);

const shotIdsOfScenes = (db: ProjectOrm, scenes: string[]): string[] =>
  scenes.length === 0 ? [] : db.select({ id: shot.id }).from(shot).where(inArray(shot.sceneId, scenes)).all().map((r) => r.id);

const shotIdsOfLooks = (db: ProjectOrm, looks: string[]): string[] =>
  looks.length === 0 ? [] : [...new Set(db.select({ id: shotLook.shotId }).from(shotLook).where(inArray(shotLook.lookId, looks)).all().map((r) => r.id))];

/** `from` changed on `subjectId` (project id for project scope): every downstream stage inside that scope becomes `needs_review`. Returns how many changed. */
export function invalidateDownstream(db: ProjectOrm, env: InvalidateEnv, from: StageRef, subjectId: string, reason: 'invalidated' | 'reopened' = 'invalidated'): number {
  const scenes = from.subjectType === 'project' ? sceneIds(db) : from.subjectType === 'scene' ? [subjectId] : [];
  const targets: Target[] = downstreamStages(from).map((s) => {
    if (s.subjectType === 'project') return { ...s, subjectIds: [env.projectId] };
    if (s.subjectType === 'scene') return { ...s, subjectIds: scenes };
    return { ...s, subjectIds: from.subjectType === 'shot' ? [subjectId] : shotIdsOfScenes(db, scenes) };
  });
  return mark(db, env, targets, reason);
}

/** The script changed: scenes and everything below it. */
export const invalidateForScript = (db: ProjectOrm, env: InvalidateEnv): number =>
  invalidateDownstream(db, env, { subjectType: 'project', stage: 'script' }, env.projectId);

/** One scene was edited: only that scene's shots. */
export const invalidateForScene = (db: ProjectOrm, env: InvalidateEnv, sceneId: string, reason: 'invalidated' | 'reopened' = 'invalidated'): number =>
  invalidateDownstream(db, env, { subjectType: 'scene', stage: 'scene' }, sceneId, reason);

/** The scene bible changed: when the scene has a plan with results, that plan and (through the edges) its shots become `needs_review`; otherwise nothing. */
export function invalidateForBible(db: ProjectOrm, env: InvalidateEnv, sceneId: string): number {
  const plan = db
    .select({ status: stageRecord.status })
    .from(stageRecord)
    .where(and(eq(stageRecord.projectId, env.projectId), eq(stageRecord.subjectType, 'scene'), eq(stageRecord.subjectId, sceneId), eq(stageRecord.stage, 'plan')))
    .get();
  if (plan === undefined || !HAS_RESULTS.includes(plan.status as StageRecord['status'])) return 0;
  return invalidateDownstream(db, env, { subjectType: 'scene', stage: 'bible' }, sceneId);
}

/** A look's sheet or voice asset changed: the shots that use the look. */
export const invalidateForLook = (db: ProjectOrm, env: InvalidateEnv, lookId: string): number =>
  mark(db, env, [{ subjectType: 'shot', subjectIds: shotIdsOfLooks(db, [lookId]), stage: 'shot' }]);

/** A subject's design card changed: the shots that use any of its looks. */
export function invalidateForSubject(db: ProjectOrm, env: InvalidateEnv, subjectId: string): number {
  const looks = db.select({ id: look.id }).from(look).where(eq(look.subjectId, subjectId)).all().map((r) => r.id);
  return mark(db, env, [{ subjectType: 'shot', subjectIds: shotIdsOfLooks(db, looks), stage: 'shot' }]);
}

/** An asset changed: the shots whose looks reference it. */
export function invalidateForAsset(db: ProjectOrm, env: InvalidateEnv, assetId: string): number {
  const looks = db.select({ id: look.id }).from(look).where(or(eq(look.lockedSheetAssetId, assetId), eq(look.voiceRefAssetId, assetId))).all().map((r) => r.id);
  return mark(db, env, [{ subjectType: 'shot', subjectIds: shotIdsOfLooks(db, looks), stage: 'shot' }]);
}

/** The video type changed: the director-plan stages (own subject: the project) become `needs_review`; nothing is redone. */
export const invalidateForVideoType = (db: ProjectOrm, env: InvalidateEnv, stages: StageRef[] = DIRECTOR_PLAN_STAGES): number =>
  mark(db, env, stages.map((s) => ({ subjectType: s.subjectType, stage: s.stage, subjectIds: s.subjectType === 'project' ? [env.projectId] : ('all' as const) })));

/** The style lock changed (relock): every `shot` stage of the project that has results. Asset stages join with V4. */
export const invalidateForStyle = (db: ProjectOrm, env: InvalidateEnv): number => mark(db, env, [{ subjectType: 'shot', subjectIds: 'all', stage: 'shot' }]);

/**
 * Frame or end state a later shot was built from changed on `shotId` (DL-109 (4), DL-119): `chain` marks the run of `chain_prev`
 * shots right after it in its scene; `continuity` marks the next shot (chained or not). Shots without stage results stay untouched.
 */
export function invalidateForChain(db: ProjectOrm, env: InvalidateEnv, shotId: string, opts: { chain: boolean; continuity: boolean }): number {
  const me = db.select({ sceneId: shot.sceneId, orderKey: shot.orderKey }).from(shot).where(eq(shot.id, shotId)).get();
  if (me === undefined) return 0;
  const later = db.select({ id: shot.id, chainPrev: shot.chainPrev, orderKey: shot.orderKey }).from(shot).where(eq(shot.sceneId, me.sceneId)).all()
    .filter((s) => s.orderKey > me.orderKey)
    .sort((a, b) => (a.orderKey < b.orderKey ? -1 : 1));
  const ids = new Set<string>();
  if (opts.continuity && later[0] !== undefined) ids.add(later[0].id);
  if (opts.chain) for (const s of later) { if (!s.chainPrev) break; ids.add(s.id); }
  return mark(db, env, [{ subjectType: 'shot', subjectIds: [...ids], stage: 'shot' }]);
}

/** `carryContinuity` project setting (absent = on, V8-T04). */
export function carryContinuityOn(sqlite: { prepare(sql: string): { get(): unknown } }): boolean {
  const r = sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string } | undefined;
  return r === undefined || (JSON.parse(r.s) as { carryContinuity?: unknown }).carryContinuity !== false;
}
