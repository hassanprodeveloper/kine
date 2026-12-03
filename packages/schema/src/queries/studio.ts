import * as z from "zod";
import { ATTEMPT_STATES } from "../events/attempt";
import { UlidSchema } from "../ids";
import { StudioModalitySchema } from "../commands/studio";
import { defineQuerySchemas } from "./map";

/** `studio.history` (spec 16 §8): newest first, cursor-paged; `total` is the filtered count (H12). */
export const StudioHistoryPayloadSchema = z.strictObject({
  type: z.enum(["all", "image", "video"]),
  favorites: z.boolean(),
  cursor: z.string().min(1).optional(),
  limit: z.number().int().min(1).max(60),
});
export const StudioHistoryItemSchema = z.strictObject({
  takeId: UlidSchema,
  submissionId: UlidSchema,
  modality: StudioModalitySchema,
  modelId: z.string(),
  status: z.enum(ATTEMPT_STATES),
  /** The provider's status string only (e.g. `queued`); never URLs or raw bodies. */
  providerStatus: z.string().nullable(),
  favorite: z.boolean(),
  posterAssetId: z.string().nullable(),
  outputAssetId: z.string().nullable(),
  promptHead: z.string(),
  createdAt: z.number(),
});
export const StudioHistoryResultSchema = z.strictObject({
  items: z.array(StudioHistoryItemSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().min(0),
});

/** `studio.models {modality}` (DL-44): usable models (saved-key providers only) with chip specs and defaults from the manifest. */
export const StudioModelsPayloadSchema = z.strictObject({ modality: StudioModalitySchema });
export const StudioModelOptionSpecSchema = z.strictObject({
  key: z.string(),
  label: z.string(),
  values: z.array(z.union([z.string(), z.number(), z.boolean()])),
  default: z.union([z.string(), z.number(), z.boolean()]).nullable(),
});
export const StudioModelsItemSchema = z.strictObject({
  id: z.string(),
  label: z.string(),
  provider: z.string(),
  modality: StudioModalitySchema,
  specs: z.array(StudioModelOptionSpecSchema),
});
export const StudioModelsResultSchema = z.strictObject({ models: z.array(StudioModelsItemSchema) });

/** `studio.library {}` (spec 16 §8, app stream): the library's project id; Home runs every `studio.*` call on `project:<projectId>`. */
export const StudioLibraryPayloadSchema = z.strictObject({});
export const StudioLibraryResultSchema = z.strictObject({ projectId: UlidSchema });

declare module "./map" {
  interface QueryMap {
    "studio.history": { payload: z.input<typeof StudioHistoryPayloadSchema>; result: z.output<typeof StudioHistoryResultSchema> };
    "studio.library": { payload: z.input<typeof StudioLibraryPayloadSchema>; result: z.output<typeof StudioLibraryResultSchema> };
    "studio.models": { payload: z.input<typeof StudioModelsPayloadSchema>; result: z.output<typeof StudioModelsResultSchema> };
  }
}

defineQuerySchemas({
  "studio.history": { payload: StudioHistoryPayloadSchema, result: StudioHistoryResultSchema },
  "studio.library": { payload: StudioLibraryPayloadSchema, result: StudioLibraryResultSchema },
  "studio.models": { payload: StudioModelsPayloadSchema, result: StudioModelsResultSchema },
});
