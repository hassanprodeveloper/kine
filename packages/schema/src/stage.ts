// Stage ledger vocabulary (DL-109, 02 §stage_record, 04 §"Stage ledger and invalidation").
import * as z from 'zod';

export const STAGE_STATUSES = ['draft', 'awaiting_confirmation', 'confirmed', 'generating', 'failed', 'needs_review', 'skipped'] as const;
export const STAGE_SUBJECT_TYPES = ['project', 'sequence', 'scene', 'shot'] as const;
export const STAGE_REASONS = ['invalidated', 'reopened'] as const;

export const STAGE_EVENT_REASONS = ['invalidated', 'reopened', 'user', 'engine'] as const;

export const StageStatusSchema = z.enum(STAGE_STATUSES);
export const StageSubjectTypeSchema = z.enum(STAGE_SUBJECT_TYPES);
export const StageReasonSchema = z.enum(STAGE_REASONS);
/** Who moved a stage, in `stage.updated` (03 §2): the column `reason` is narrower (02 §stage_record). */
export const StageEventReasonSchema = z.enum(STAGE_EVENT_REASONS);

export const StageRecordSchema = z.strictObject({
  id: z.string(),
  projectId: z.string(),
  subjectType: StageSubjectTypeSchema,
  /** The scope id; for a project-scope stage, the project id. */
  subjectId: z.string(),
  stage: z.string().min(1),
  status: StageStatusSchema,
  reason: StageReasonSchema.nullable(),
  updatedAt: z.number().int(),
  reopenedAt: z.string().nullable(),
  reopenCount: z.number().int().min(0),
});

export type StageEventReason = z.infer<typeof StageEventReasonSchema>;
export type StageStatus = z.infer<typeof StageStatusSchema>;
export type StageSubjectType = z.infer<typeof StageSubjectTypeSchema>;
export type StageRecord = z.infer<typeof StageRecordSchema>;

/** The `stage_record` table row as stored (migration 0011). */
export const StageRecordRowSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  subject_type: StageSubjectTypeSchema,
  subject_id: z.string(),
  stage: z.string(),
  status: StageStatusSchema,
  reason: StageReasonSchema.nullable(),
  updated_at: z.number().int(),
  reopened_at: z.string().nullable(),
  reopen_count: z.number().int(),
});
