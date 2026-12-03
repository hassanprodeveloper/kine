// Invalidation engine (V2-T03, ST-03, DL-109): marks dependents `needs_review`. Never deletes, never starts work, never calls a command.
import { and, eq, inArray, or } from 'drizzle-orm';
import { StageSubjectTypeSchema, type EventMap, type StageRecord } from '@kine/schema';
import type { EmitInput } from '../events/log';
import type { ProjectOrm } from '../project/db';
import { look, scene, shot, shotLook, stageRecord } from '../project/schema';
import { downstreamStages, type StageRef } from './graph';

export type StageEmit = (inputs: EmitInput<keyof EventMap>[]) => unknown;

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

function mark(db: ProjectOrm, env: InvalidateEnv, targets: Target[], because: string): number {
  let count = 0;
  const events: EmitInput<keyof EventMap>[] = [];
  for (const t of targets) {
    if (t.subjectIds !== 'all' && t.subjectIds.length === 0) continue;
    const where = [eq(stageRecord.projectId, env.projectId), eq(stageRecord.subjectType, t.subjectType), eq(stageRecord.stage, t.stage), inArray(stageRecord.status, HAS_RESULTS)];
    if (t.subjectIds !== 'all') where.push(inArray(stageRecord.subjectId, t.subjectIds));
    const rows = db.select().from(stageRecord).where(and(...where)).all();
    for (const r of rows) {
      db.update(stageRecord).set({ status: 'needs_review', reason: 'invalidated', updatedAt: env.now }).where(eq(stageRecord.id, r.id)).run();
      events.push({ type: 'stage.invalidated', entityId: r.id, data: { subject: { type: StageSubjectTypeSchema.parse(r.subjectType), id: r.subjectId }, stage: r.stage, because } });
      count += 1;
    }
  }
  if (events.length > 0) env.emit(events);
  return count;
}

const sceneIds = (db: ProjectOrm): string[] => db.select({ id: scene.id }).from(scene).all().map((r) => r.id);

const shotIdsOfScenes = (db: ProjectOrm, scenes: string[]): string[] =>
  scenes.length === 0 ? [] : db.select({ id: shot.id }).from(shot).where(inArray(shot.sceneId, scenes)).all().map((r) => r.id);

const shotIdsOfLooks = (db: ProjectOrm, looks: string[]): string[] =>
  looks.length === 0 ? [] : [...new Set(db.select({ id: shotLook.shotId }).from(shotLook).where(inArray(shotLook.lookId, looks)).all().map((r) => r.id))];

/** `from` changed on `subjectId` (project id for project scope): every downstream stage inside that scope becomes `needs_review`. Returns how many changed. */
export function invalidateDownstream(db: ProjectOrm, env: InvalidateEnv, from: StageRef, subjectId: string, because: string): number {
  const scenes = from.subjectType === 'project' ? sceneIds(db) : from.subjectType === 'scene' ? [subjectId] : [];
  const targets: Target[] = downstreamStages(from).map((s) => {
    if (s.subjectType === 'project') return { ...s, subjectIds: [env.projectId] };
    if (s.subjectType === 'scene') return { ...s, subjectIds: scenes };
    return { ...s, subjectIds: from.subjectType === 'shot' ? [subjectId] : shotIdsOfScenes(db, scenes) };
  });
  return mark(db, env, targets, because);
}

/** The script changed: scenes and everything below it. */
export const invalidateForScript = (db: ProjectOrm, env: InvalidateEnv): number =>
  invalidateDownstream(db, env, { subjectType: 'project', stage: 'script' }, env.projectId, 'script');

/** One scene was edited: only that scene's shots. */
export const invalidateForScene = (db: ProjectOrm, env: InvalidateEnv, sceneId: string): number =>
  invalidateDownstream(db, env, { subjectType: 'scene', stage: 'scene' }, sceneId, `scene:${sceneId}`);

/** A look's sheet or voice asset changed: the shots that use the look. */
export const invalidateForLook = (db: ProjectOrm, env: InvalidateEnv, lookId: string): number =>
  mark(db, env, [{ subjectType: 'shot', subjectIds: shotIdsOfLooks(db, [lookId]), stage: 'shot' }], `look:${lookId}`);

/** An asset changed: the shots whose looks reference it. */
export function invalidateForAsset(db: ProjectOrm, env: InvalidateEnv, assetId: string): number {
  const looks = db.select({ id: look.id }).from(look).where(or(eq(look.lockedSheetAssetId, assetId), eq(look.voiceRefAssetId, assetId))).all().map((r) => r.id);
  return mark(db, env, [{ subjectType: 'shot', subjectIds: shotIdsOfLooks(db, looks), stage: 'shot' }], `asset:${assetId}`);
}
