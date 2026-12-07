import * as z from "zod";
import { LlmUsageLimitsSchema } from "../events/llm";
import { defineQuerySchemas } from "./map";

/** `llm.usageLimits`: the latest stored Claude Code usage reading (DL-81), or null before the first one. */
export const LlmUsageLimitsPayloadSchema = z.strictObject({});
export const LlmUsageLimitsResultSchema = LlmUsageLimitsSchema.nullable();

/** `llm.runResult` (V14-T10, A-V14-T10-1): the parsed result file of one succeeded run, or null while there is none. */
export const LlmRunResultPayloadSchema = z.strictObject({ runId: z.string().min(1) });
export const LlmRunResultResultSchema = z.unknown().nullable();

declare module "./map" {
  interface QueryMap {
    "llm.usageLimits": { payload: z.input<typeof LlmUsageLimitsPayloadSchema>; result: z.output<typeof LlmUsageLimitsResultSchema> };
    "llm.runResult": { payload: z.input<typeof LlmRunResultPayloadSchema>; result: z.output<typeof LlmRunResultResultSchema> };
  }
}

defineQuerySchemas({
  "llm.runResult": { payload: LlmRunResultPayloadSchema, result: LlmRunResultResultSchema },
  "llm.usageLimits": { payload: LlmUsageLimitsPayloadSchema, result: LlmUsageLimitsResultSchema },
});
