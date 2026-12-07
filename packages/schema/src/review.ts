// V9-T01: rubric, stored review, QC report, ladder rungs and fix-round mark kept in `take.review_json`.
import * as z from 'zod';
import { IssueCategorySchema, IssueSeveritySchema, LikelyCauseSchema } from './issue';

export const RUBRIC_AXES = ['identity', 'action', 'camera', 'look', 'technical'] as const;
export const RubricAxisSchema = z.enum(RUBRIC_AXES);
export type RubricAxis = z.infer<typeof RubricAxisSchema>;

const Score = z.number().int().min(1).max(5);
export const RubricScoresSchema = z.strictObject({
  identity: Score,
  action: Score,
  camera: Score,
  look: Score,
  technical: Score,
});
export type RubricScores = z.infer<typeof RubricScoresSchema>;

export const RUBRIC_PASS_LINE = 3;
export const rubricPasses = (scores: RubricScores): boolean => RUBRIC_AXES.every((a) => scores[a] >= RUBRIC_PASS_LINE);

export const RUBRIC_TEXT: Record<RubricAxis, string> = {
  identity: 'Identity: 1 means the people, creatures or objects look like different ones than the references, 5 means they match the references in every detail.',
  action: 'Action: 1 means the shot does not show the described action, 5 means it plays out exactly as described.',
  camera: 'Camera: 1 means the framing and movement ignore the brief, 5 means the framing and movement match it.',
  look: 'Look: 1 means the colour, light and style clash with the film look, 5 means they fit it seamlessly.',
  technical: 'Technical: 1 means glitches, warping, artifacts or text errors ruin the shot, 5 means the shot is clean from first frame to last.',
};

export const TakeReviewIssueSchema = z.strictObject({
  axis: RubricAxisSchema,
  category: IssueCategorySchema,
  severity: IssueSeveritySchema,
  description: z.string().min(1).max(500),
  fixInstruction: z.string().min(1).max(300),
  likelyCause: LikelyCauseSchema,
  frame: z.number().int().min(1).optional(),
});
export type TakeReviewIssue = z.infer<typeof TakeReviewIssueSchema>;

export const TakeReviewOutputSchema = z
  .strictObject({
    scores: RubricScoresSchema,
    issues: z.array(TakeReviewIssueSchema).max(12),
    summary: z.string().min(1).max(500),
  })
  .superRefine((v, ctx) => {
    for (const axis of RUBRIC_AXES) {
      if (v.scores[axis] < RUBRIC_PASS_LINE && !v.issues.some((i) => i.axis === axis)) {
        ctx.addIssue({ code: 'custom', path: ['issues'], message: `axis ${axis} scored below ${RUBRIC_PASS_LINE} with no issue on it` });
      }
    }
  });
export type TakeReviewOutput = z.infer<typeof TakeReviewOutputSchema>;

export const TakeReviewSchema = z.strictObject({
  scores: RubricScoresSchema,
  pass: z.boolean(),
  summary: z.string(),
  issueIds: z.array(z.string()),
  runId: z.string(),
  reviewedAt: z.number().int(),
});
export type TakeReview = z.infer<typeof TakeReviewSchema>;

export const QC_CHECKS = ['black_frames', 'duration_mismatch', 'loudness_off', 'silence_gap'] as const;
export const QcCheckSchema = z.enum(QC_CHECKS);
export const QcFindingSchema = z.strictObject({
  check: QcCheckSchema,
  severity: z.enum(['warn', 'error']),
  message: z.string(),
  atMs: z.number().int().nullable(),
  durationMs: z.number().int().nullable(),
  value: z.number().nullable(),
});
export type QcFinding = z.infer<typeof QcFindingSchema>;

/** `relPath` is relative to the project root. */
export const ReviewImageSchema = z.strictObject({ assetId: z.string(), relPath: z.string() });
export type ReviewImage = z.infer<typeof ReviewImageSchema>;

export const QcReportSchema = z.strictObject({
  findings: z.array(QcFindingSchema),
  measured: z.strictObject({
    durationMs: z.number().int(),
    hasAudio: z.boolean(),
    integratedLufs: z.number().nullable(),
  }),
  contactSheet: ReviewImageSchema.nullable(),
  strips: z.array(ReviewImageSchema),
  ranAt: z.number().int(),
});
export type QcReport = z.infer<typeof QcReportSchema>;

export const LADDER_RUNGS = ['prompt_edit', 'reference_swap', 'model_change', 'reopen_upstream'] as const;
export const LadderRungSchema = z.enum(LADDER_RUNGS);
export type LadderRung = z.infer<typeof LadderRungSchema>;

export const FixRoundMarkSchema = z.strictObject({ roundId: z.string(), recheck: z.enum(['pending', 'done']) });
export type FixRoundMark = z.infer<typeof FixRoundMarkSchema>;

export const ReviewRecordSchema = z.strictObject({
  review: TakeReviewSchema.nullable(),
  qc: QcReportSchema.nullable(),
  fixRound: FixRoundMarkSchema.nullable(),
});
export type ReviewRecord = z.infer<typeof ReviewRecordSchema>;
export const EMPTY_REVIEW_RECORD: ReviewRecord = { review: null, qc: null, fixRound: null };
