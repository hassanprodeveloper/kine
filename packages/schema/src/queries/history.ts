import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineQuerySchemas } from "./map";

/** `history.state {projectId}` (03 §4, A-V17-5): the undo/redo stack flags without applying anything; drives the canvas toolbar buttons. */
export const HistoryStatePayloadSchema = z.strictObject({ projectId: UlidSchema });
export const HistoryStateResultSchema = z.strictObject({ canUndo: z.boolean(), canRedo: z.boolean() });

declare module "./map" {
  interface QueryMap {
    "history.state": { payload: z.input<typeof HistoryStatePayloadSchema>; result: z.output<typeof HistoryStateResultSchema> };
  }
}

defineQuerySchemas({
  "history.state": { payload: HistoryStatePayloadSchema, result: HistoryStateResultSchema },
});
