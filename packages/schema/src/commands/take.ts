import * as z from "zod";
import { TakeEndStateInputSchema } from "../end-state";
import { UlidSchema } from "../ids";
import { PinSchema } from "../issue";
import { QcFindingSchema } from "../review";
import { ShotSpecSchema } from "../shotspec";
import { defineCommandSchemas } from "./map";

/**
 * `take.approve` (03 §3, W24): selects the take on its card and approves the shot (`selected_take_id`, `shot.approved_at`,
 * `shot.status = 'approved'`). It starts no job, attempt or take (C13). A repeat answers `already_approved`.
 */
export const TakeApprovePayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeApproveResultSchema = z.strictObject({
  takeId: UlidSchema,
  cardId: UlidSchema,
  outcome: z.enum(["approved", "already_approved"]),
});

/**
 * `take.finalize` (03 §3, W25, A-8): generates the final take of an approved shot whose selected take is a ready draft. The
 * final take is a new take (`kind='final'`, `parent_take_id` = the draft); when it is ready it becomes the selected take and
 * the shot stays approved. `resolution` defaults to the manifest's first final resolution. A repeat while a final take exists
 * answers `already_finalizing` with that take.
 */
export const TakeFinalizePayloadSchema = z.strictObject({ takeId: UlidSchema, resolution: z.string().min(1).optional() });
export const TakeFinalizeResultSchema = z.strictObject({
  takeId: UlidSchema,
  draftTakeId: UlidSchema,
  cardId: UlidSchema,
  outcome: z.enum(["submitted", "already_finalizing"]),
});

/** `take.reportIssue` (DL-99): stores an `issue` row from the user's note and optional pin. */
export const TakeReportIssuePayloadSchema = z.strictObject({
  takeId: UlidSchema,
  note: z.string().min(1).max(2000),
  pin: PinSchema.optional(),
});
export const TakeReportIssueResultSchema = z.strictObject({ issueId: UlidSchema });

/** `take.analyzeIssue` (DL-99, 08 §7): Claude turns the reported issue into structured issues. */
export const TakeAnalyzeIssuePayloadSchema = z.strictObject({ issueId: UlidSchema });
export const TakeAnalyzeIssueResultSchema = z.strictObject({ issueIds: z.array(UlidSchema), summary: z.string() });

/** `take.review` (V9-T02, 08 §7): Claude scores a shot video take on the rubric and files each problem as a `review` issue. */
export const TakeReviewPayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeReviewResultSchema = z.strictObject({ takeId: UlidSchema, pass: z.boolean(), issueIds: z.array(UlidSchema) });

/** `take.runQc` (V9-T03, Q-V9-3): free deterministic media checks of a shot video take; the report is stored in `take.review_json`. */
export const TakeRunQcPayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeRunQcResultSchema = z.strictObject({ takeId: UlidSchema, findings: z.array(QcFindingSchema) });

/** `take.revise` (DL-99): a new take on the same card from the chosen issues; replaces `take.reviseAfterReject`. */
export const TakeRevisePayloadSchema = z
  .strictObject({
    fromTakeId: UlidSchema,
    issueIds: z.array(UlidSchema).min(1),
    withLessons: z.boolean(),
    /** The user's edited issue text (DL-99 (3)); each id must also be in `issueIds`. Stored on `issue.note` before the revise starts. */
    issueEdits: z.array(z.strictObject({ issueId: UlidSchema, note: z.string().min(1).max(500) })).optional(),
  })
  .refine((p) => (p.issueEdits ?? []).every((e) => p.issueIds.includes(e.issueId)), { message: 'issueEdits must name ticked issues', path: ['issueEdits'] });
export const TakeReviseResultSchema = z.strictObject({ takeId: UlidSchema });

/** `take.select` (DL-99): Accept and Restore; sets `current_take_id` and `selected_take_id` on the card. */
export const TakeSelectPayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeSelectResultSchema = z.strictObject({ cardId: UlidSchema, takeId: UlidSchema });

/** `take.contentRewrite` (V14-T10, 09 error taxonomy): after `content_rejected`, Claude proposes a rewritten spec and prompt. Nothing is saved or submitted. */
export const TakeContentRewritePayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeContentRewriteResultSchema = z.strictObject({ runId: z.string().min(1) });
/** Output of step `content.rewrite` (08 §7). */
export const ContentRewriteOutputSchema = z.strictObject({ spec: ShotSpecSchema, prompt: z.string().min(1), changeNote: z.string() });
export type ContentRewriteOutput = z.output<typeof ContentRewriteOutputSchema>;

/** `take.setEndState` (DL-V8-T08): sets (source `user`) or clears (`null`) the end state of a shot video take. */
export const TakeSetEndStatePayloadSchema = z.strictObject({ takeId: UlidSchema, endState: TakeEndStateInputSchema.nullable() });
export const TakeSetEndStateResultSchema = z.strictObject({ takeId: UlidSchema });

/** `take.writeEndState` (V8-T11, DL-119): Claude reads the take's last frame and writes its end state (source `claude`). Only on the user's press. */
export const TakeWriteEndStatePayloadSchema = z.strictObject({ takeId: UlidSchema });
export const TakeWriteEndStateResultSchema = z.strictObject({ takeId: UlidSchema, endState: TakeEndStateInputSchema });

declare module "./map" {
  interface CommandMap {
    "take.approve": { payload: z.input<typeof TakeApprovePayloadSchema>; result: z.output<typeof TakeApproveResultSchema> };
    "take.finalize": { payload: z.input<typeof TakeFinalizePayloadSchema>; result: z.output<typeof TakeFinalizeResultSchema> };
    "take.reportIssue": { payload: z.input<typeof TakeReportIssuePayloadSchema>; result: z.output<typeof TakeReportIssueResultSchema> };
    "take.setEndState": { payload: z.input<typeof TakeSetEndStatePayloadSchema>; result: z.output<typeof TakeSetEndStateResultSchema> };
    "take.writeEndState": { payload: z.input<typeof TakeWriteEndStatePayloadSchema>; result: z.output<typeof TakeWriteEndStateResultSchema> };
    "take.analyzeIssue": { payload: z.input<typeof TakeAnalyzeIssuePayloadSchema>; result: z.output<typeof TakeAnalyzeIssueResultSchema> };
    "take.review": { payload: z.input<typeof TakeReviewPayloadSchema>; result: z.output<typeof TakeReviewResultSchema> };
    "take.runQc": { payload: z.input<typeof TakeRunQcPayloadSchema>; result: z.output<typeof TakeRunQcResultSchema> };
    "take.revise": { payload: z.input<typeof TakeRevisePayloadSchema>; result: z.output<typeof TakeReviseResultSchema> };
    "take.select": { payload: z.input<typeof TakeSelectPayloadSchema>; result: z.output<typeof TakeSelectResultSchema> };
    "take.contentRewrite": { payload: z.input<typeof TakeContentRewritePayloadSchema>; result: z.output<typeof TakeContentRewriteResultSchema> };
  }
}

defineCommandSchemas({
  "take.approve": { payload: TakeApprovePayloadSchema, result: TakeApproveResultSchema },
  "take.finalize": { payload: TakeFinalizePayloadSchema, result: TakeFinalizeResultSchema },
  "take.reportIssue": { payload: TakeReportIssuePayloadSchema, result: TakeReportIssueResultSchema },
  "take.setEndState": { payload: TakeSetEndStatePayloadSchema, result: TakeSetEndStateResultSchema },
  "take.writeEndState": { payload: TakeWriteEndStatePayloadSchema, result: TakeWriteEndStateResultSchema },
  "take.analyzeIssue": { payload: TakeAnalyzeIssuePayloadSchema, result: TakeAnalyzeIssueResultSchema },
  "take.review": { payload: TakeReviewPayloadSchema, result: TakeReviewResultSchema },
  "take.runQc": { payload: TakeRunQcPayloadSchema, result: TakeRunQcResultSchema },
  "take.revise": { payload: TakeRevisePayloadSchema, result: TakeReviseResultSchema },
  "take.select": { payload: TakeSelectPayloadSchema, result: TakeSelectResultSchema },
  "take.contentRewrite": { payload: TakeContentRewritePayloadSchema, result: TakeContentRewriteResultSchema },
});
