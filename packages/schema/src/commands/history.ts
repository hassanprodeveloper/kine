import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

// `undo {projectId}` / `redo {projectId}` (03 §3 `history`, 04 §9): engine-side stacks per project session.
// `applied` is the command type that was reverted / reapplied, null when the stack was empty.
export const HistoryPayloadSchema = z.strictObject({ projectId: UlidSchema });
export const HistoryResultSchema = z.strictObject({ applied: z.string().nullable(), canUndo: z.boolean(), canRedo: z.boolean() });

declare module "./map" {
  interface CommandMap {
    undo: { payload: z.input<typeof HistoryPayloadSchema>; result: z.output<typeof HistoryResultSchema> };
    redo: { payload: z.input<typeof HistoryPayloadSchema>; result: z.output<typeof HistoryResultSchema> };
  }
}

defineCommandSchemas({
  undo: { payload: HistoryPayloadSchema, result: HistoryResultSchema },
  redo: { payload: HistoryPayloadSchema, result: HistoryResultSchema },
});
