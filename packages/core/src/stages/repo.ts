// Stage ledger repository (V2-T02, DL-109). `upsertStage` is pure persistence; `moveStage` (V2-T12) is the one writer commands use: it also emits `stage.updated`.
import { and, asc, eq, sql } from 'drizzle-orm';
import { ulid } from 'ulid';
import { StageRecordSchema, type EventMap, type StageEventReason, StageStatusSchema, StageSubjectTypeSchema, type StageRecord, type StageSubjectType } from '@kine/schema';
import type { EmitInput } from '../events/log';
import type { ProjectOrm } from '../project/db';
import { scene, stageRecord } from '../project/schema';

export interface UpsertStageInput {
  projectId: string;
  subjectType: StageSubjectType;
  subjectId: string;
  stage: string;
  status: StageRecord['status'];
  reason?: StageRecord['reason'];
  now: number;
}

const toRecord = (r: typeof stageRecord.$inferSelect): StageRecord => StageRecordSchema.parse(r);

export function upsertStage(db: ProjectOrm, input: UpsertStageInput): StageRecord {
  StageStatusSchema.parse(input.status);
  StageSubjectTypeSchema.parse(input.subjectType);
  const row = db
    .insert(stageRecord)
    .values({
      id: ulid(),
      projectId: input.projectId,
      subjectType: input.subjectType,
      subjectId: input.subjectId,
      stage: input.stage,
      status: input.status,
      reason: input.reason ?? null,
      updatedAt: input.now,
    })
    .onConflictDoUpdate({
      target: [stageRecord.projectId, stageRecord.subjectType, stageRecord.subjectId, stageRecord.stage],
      set: { status: input.status, reason: input.reason ?? null, updatedAt: input.now },
    })
    .returning()
    .get();
  return toRecord(row);
}

export function listStages(db: ProjectOrm, projectId: string): StageRecord[] {
  return db.select().from(stageRecord).where(eq(stageRecord.projectId, projectId)).orderBy(asc(stageRecord.id)).all().map(toRecord);
}

export function listStagesBySubject(db: ProjectOrm, projectId: string, subjectType: StageSubjectType, subjectId: string): StageRecord[] {
  return db
    .select()
    .from(stageRecord)
    .where(and(eq(stageRecord.projectId, projectId), eq(stageRecord.subjectType, subjectType), eq(stageRecord.subjectId, subjectId)))
    .orderBy(asc(stageRecord.stage))
    .all()
    .map(toRecord);
}

export type StageEmit = (inputs: EmitInput<keyof EventMap>[]) => unknown;

export interface StageEnv {
  projectId: string;
  now: number;
  emit: StageEmit;
}

export interface MoveStageInput {
  subjectType: StageSubjectType;
  subjectId: string;
  stage: string;
  status: StageRecord['status'];
  /** Column reason; stored only with `needs_review` (02 §stage_record). */
  reason?: StageRecord['reason'];
  /** Who moved it, for the event. */
  eventReason: StageEventReason;
  /** A reopen: `reopen_count + 1` and `reopened_at` (04 §7). */
  reopen?: boolean;
}

/** Writes the stage row in the caller's transaction and emits one `stage.updated` when the row is new or its status or reason changed. */
export function moveStage(db: ProjectOrm, env: StageEnv, input: MoveStageInput): StageRecord {
  StageStatusSchema.parse(input.status);
  const reason = input.status === 'needs_review' ? (input.reason ?? null) : null;
  const where = and(
    eq(stageRecord.projectId, env.projectId),
    eq(stageRecord.subjectType, input.subjectType),
    eq(stageRecord.subjectId, input.subjectId),
    eq(stageRecord.stage, input.stage),
  );
  const before = db.select().from(stageRecord).where(where).get();
  const reopenSet = input.reopen === true ? { reopenedAt: new Date(env.now).toISOString(), reopenCount: sql`${stageRecord.reopenCount} + 1` } : {};
  let row: typeof stageRecord.$inferSelect;
  if (before === undefined) {
    row = db
      .insert(stageRecord)
      .values({
        id: ulid(),
        projectId: env.projectId,
        subjectType: input.subjectType,
        subjectId: input.subjectId,
        stage: input.stage,
        status: input.status,
        reason,
        updatedAt: env.now,
        ...(input.reopen === true ? { reopenedAt: new Date(env.now).toISOString(), reopenCount: 1 } : {}),
      })
      .returning()
      .get();
  } else if (before.status === input.status && before.reason === reason && input.reopen !== true) {
    return toRecord(before);
  } else {
    row = db.update(stageRecord).set({ status: input.status, reason, updatedAt: env.now, ...reopenSet }).where(where).returning().get();
  }
  env.emit([
    {
      type: 'stage.updated',
      entityId: row.id,
      data: {
        projectId: env.projectId,
        stage: input.stage,
        subjectId: input.subjectId,
        status: input.status,
        previousStatus: before === undefined ? null : StageStatusSchema.parse(before.status),
        reason: input.eventReason,
      },
    },
  ]);
  return toRecord(row);
}

/** Removes a subject's ledger rows for one stage (the subject itself is gone). */
export function deleteStage(db: ProjectOrm, projectId: string, subjectType: StageSubjectType, subjectId: string, stage: string): void {
  db.delete(stageRecord)
    .where(and(eq(stageRecord.projectId, projectId), eq(stageRecord.subjectType, subjectType), eq(stageRecord.subjectId, subjectId), eq(stageRecord.stage, stage)))
    .run();
}

/**
 * Project `scenes` stage from the scene rows (A-5: a sequence is approved only when all its scenes are): none → no row; all approved → `confirmed`;
 * else `draft`. A `needs_review` row stays until every scene is approved, or `rewrite` (script-extract rewrote the scenes) resets it.
 */
export function recomputeScenesStage(db: ProjectOrm, env: StageEnv, who: 'user' | 'engine', rewrite = false): void {
  const rows = db.select({ a: scene.approvedAt }).from(scene).all();
  if (rows.length === 0) {
    deleteStage(db, env.projectId, 'project', env.projectId, 'scenes');
    return;
  }
  const all = rows.every((r) => r.a !== null);
  const cur = db
    .select()
    .from(stageRecord)
    .where(and(eq(stageRecord.projectId, env.projectId), eq(stageRecord.subjectType, 'project'), eq(stageRecord.subjectId, env.projectId), eq(stageRecord.stage, 'scenes')))
    .get();
  if (!all && !rewrite && cur?.status === 'needs_review') return;
  moveStage(db, env, { subjectType: 'project', subjectId: env.projectId, stage: 'scenes', status: all ? 'confirmed' : 'draft', eventReason: who });
}
