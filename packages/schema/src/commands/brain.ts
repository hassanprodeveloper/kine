import * as z from "zod";
import { defineCommandSchemas } from "./map";

/** `brain.reset {}` (DL-135, spec 18 §4.4): marks the film's live session `reset`; the film comes from the stream. */
export const BrainResetPayloadSchema = z.strictObject({});
export const BrainResetResultSchema = z.strictObject({ state: z.enum(["none", "reset"]) });

declare module "./map" {
  interface CommandMap {
    "brain.reset": { payload: z.input<typeof BrainResetPayloadSchema>; result: z.output<typeof BrainResetResultSchema> };
  }
}

defineCommandSchemas({
  "brain.reset": { payload: BrainResetPayloadSchema, result: BrainResetResultSchema },
});
