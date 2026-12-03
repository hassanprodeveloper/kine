// Stage ledger repository (V2-T02, DL-109). Pure persistence: no events, no invalidation (later cards).
import { and, asc, eq } from 'drizzle-orm';
import { ulid } from 'ulid';
import { StageRecordSchema, StageStatusSchema, StageSubjectTypeSchema, type StageRecord, type StageSubjectType } from '@kine/schema';
import type { ProjectOrm } from '../project/db';
import { stageRecord } from '../project/schema';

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
