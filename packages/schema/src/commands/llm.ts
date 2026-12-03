import * as z from "zod";
import { BackendStatusSchema } from "../llm";
import { defineCommandSchemas } from "./map";

/** Slice-1 llm commands (Q-1-42). `llm.setDefault` / `llm.updateSettings` are added when implemented. */
/** DL-47: optional registered `LlmBackend` id; omitted = the default backend. */
const backend = z.string().min(1).optional();
export const LlmDetectPayloadSchema = z.object({ backend });
export const LlmTestPayloadSchema = z.object({ backend });
export const LlmOpenLoginPayloadSchema = z.object({ backend });
export const LlmSetPathPayloadSchema = z.object({ backend, path: z.string().min(1) });
export const LlmOpenLoginResultSchema = z.object({ opened: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "llm.detect": { payload: z.input<typeof LlmDetectPayloadSchema>; result: z.output<typeof BackendStatusSchema> };
    "llm.test": { payload: z.input<typeof LlmTestPayloadSchema>; result: z.output<typeof BackendStatusSchema> };
    "llm.openLogin": {
      payload: z.input<typeof LlmOpenLoginPayloadSchema>;
      result: z.output<typeof LlmOpenLoginResultSchema>;
    };
    "llm.setPath": { payload: z.input<typeof LlmSetPathPayloadSchema>; result: z.output<typeof BackendStatusSchema> };
  }
}

defineCommandSchemas({
  "llm.detect": { payload: LlmDetectPayloadSchema, result: BackendStatusSchema },
  "llm.test": { payload: LlmTestPayloadSchema, result: BackendStatusSchema },
  "llm.openLogin": { payload: LlmOpenLoginPayloadSchema, result: LlmOpenLoginResultSchema },
  "llm.setPath": { payload: LlmSetPathPayloadSchema, result: BackendStatusSchema },
});
