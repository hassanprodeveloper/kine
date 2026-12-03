import * as z from "zod";
import { LlmUsageLimitsSchema } from "../events/llm";
import { defineQuerySchemas } from "./map";

/** `llm.usageLimits`: the latest stored Claude Code usage reading (DL-81), or null before the first one. */
export const LlmUsageLimitsPayloadSchema = z.strictObject({});
export const LlmUsageLimitsResultSchema = LlmUsageLimitsSchema.nullable();

declare module "./map" {
  interface QueryMap {
    "llm.usageLimits": { payload: z.input<typeof LlmUsageLimitsPayloadSchema>; result: z.output<typeof LlmUsageLimitsResultSchema> };
  }
}

defineQuerySchemas({
  "llm.usageLimits": { payload: LlmUsageLimitsPayloadSchema, result: LlmUsageLimitsResultSchema },
});
