import * as z from "zod";
import { defineQuerySchemas } from "./map";
import { AppSettingsSchema } from "../settings";
import { LlmStatusSchema } from "../events/llm";

export const AppPingPayloadSchema = z.object({}).strict();
export const AppPingResultSchema = z.object({ pong: z.literal(true), at: z.number() });

declare module "./map" {
  interface QueryMap {
    "app.ping": {
      payload: z.input<typeof AppPingPayloadSchema>;
      result: z.output<typeof AppPingResultSchema>;
    };
  }
}

defineQuerySchemas({
  "app.ping": { payload: AppPingPayloadSchema, result: AppPingResultSchema },
});

// app.snapshot (03 §3 queries; shape per Task 1.08a Exact values; wave-4 contract stub, Q-1-50).
// `llm` reuses the 03 §2 `llm.status` event payload; `connectivity` is null until slice 3 (3.10).
export const AppSnapshotPayloadSchema = z.object({}).strict();
export const AppSnapshotProviderSchema = z.strictObject({
  provider: z.string(),
  kind: z.enum(["api_key", "access_key", "secret_key"]),
  last4: z.string().nullable(),
  status: z.enum(["untested", "valid", "invalid", "quota"]),
  testedAt: z.number().nullable(),
});
export const AppSnapshotResultSchema = z.strictObject({
  settings: AppSettingsSchema,
  providers: z.array(AppSnapshotProviderSchema),
  llm: LlmStatusSchema.nullable(),
  connectivity: z.null(),
  /** V15-T01: the app version shown in Settings → About; absent when the host did not pass one. */
  appVersion: z.string().optional(),
  lastSeq: z.number().int().nonnegative(),
});
export type AppSnapshot = z.output<typeof AppSnapshotResultSchema>;

declare module "./map" {
  interface QueryMap {
    "app.snapshot": {
      payload: z.input<typeof AppSnapshotPayloadSchema>;
      result: z.output<typeof AppSnapshotResultSchema>;
    };
  }
}

defineQuerySchemas({
  "app.snapshot": { payload: AppSnapshotPayloadSchema, result: AppSnapshotResultSchema },
});
