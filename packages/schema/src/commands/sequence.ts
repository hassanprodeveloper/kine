import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// Sequence commands (03 §3 `sequence`, DL-106/DL-121). A sequence is a contiguous run of scenes; none of these starts work or spends.
// The id is a plain string: the fixed `implicit_sequence` row is not a ULID.
const SequenceIdSchema = z.string().min(1);

export const SequenceSplitPayloadSchema = z.strictObject({
  sceneId: UlidSchema,
  title: z.string().min(1).max(120),
  actLabel: z.string().min(1).max(60).optional(),
  summary: z.string().max(600).optional(),
});
export const SequenceSplitResultSchema = z.strictObject({ sequenceId: SequenceIdSchema });

/** Only the fields present change; `actLabel: null` clears the label. */
export const SequenceUpdatePayloadSchema = z.strictObject({
  sequenceId: SequenceIdSchema,
  title: z.string().min(1).max(120).optional(),
  actLabel: z.string().min(1).max(60).nullable().optional(),
  summary: z.string().max(600).optional(),
});
export const SequenceUpdateResultSchema = z.strictObject({ sequenceId: SequenceIdSchema });

export const SequenceMergePayloadSchema = z.strictObject({ sequenceId: SequenceIdSchema });
export const SequenceMergeResultSchema = z.strictObject({ intoSequenceId: SequenceIdSchema });

export const SequenceMoveScenePayloadSchema = z.strictObject({ sceneId: UlidSchema, sequenceId: SequenceIdSchema });
export const SequenceMoveSceneResultSchema = z.strictObject({ sceneId: UlidSchema });

declare module "./map" {
  interface CommandMap {
    "sequence.split": { payload: z.input<typeof SequenceSplitPayloadSchema>; result: z.output<typeof SequenceSplitResultSchema> };
    "sequence.update": { payload: z.input<typeof SequenceUpdatePayloadSchema>; result: z.output<typeof SequenceUpdateResultSchema> };
    "sequence.merge": { payload: z.input<typeof SequenceMergePayloadSchema>; result: z.output<typeof SequenceMergeResultSchema> };
    "sequence.moveScene": { payload: z.input<typeof SequenceMoveScenePayloadSchema>; result: z.output<typeof SequenceMoveSceneResultSchema> };
  }
}

defineCommandSchemas({
  "sequence.split": { payload: SequenceSplitPayloadSchema, result: SequenceSplitResultSchema },
  "sequence.update": { payload: SequenceUpdatePayloadSchema, result: SequenceUpdateResultSchema },
  "sequence.merge": { payload: SequenceMergePayloadSchema, result: SequenceMergeResultSchema },
  "sequence.moveScene": { payload: SequenceMoveScenePayloadSchema, result: SequenceMoveSceneResultSchema },
});
