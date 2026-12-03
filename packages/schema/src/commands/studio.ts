import * as z from "zod";
import { STUDIO_MODALITIES } from "../entities";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/** Studio commands (spec 16 §8, 03 §3). Card menu, re-run, delete, download and the overlay are Unspecified (Q9): not added. */
export const StudioModalitySchema = z.enum(STUDIO_MODALITIES);
export const StudioReferenceKindSchema = z.enum(["image", "video", "audio"]);

export const StudioReferenceSchema = z.strictObject({ assetId: z.string().min(1), role: z.string().min(1) });

/** `studio.generate`: creates the history card first, then submits (H7). One take per output (image-count option). */
export const StudioGeneratePayloadSchema = z.strictObject({
  modality: StudioModalitySchema,
  modelId: z.string().min(1),
  prompt: z.string().min(1),
  options: z.record(z.string(), z.unknown()).default({}),
  references: z.array(StudioReferenceSchema).default([]),
  refine: z.boolean().default(false),
});
export const StudioGenerateResultSchema = z.strictObject({
  submissionId: UlidSchema,
  takeIds: z.array(UlidSchema).min(1),
});

/** `studio.attach {source:'file', path?}`: without a `path` the engine opens the host file dialog (A-56); copies a reference file into `_studio/inputs/`. `source:'take'` is Unspecified (§8.1). */
export const StudioAttachPayloadSchema = z.strictObject({ source: z.literal("file"), path: z.string().min(1).optional() });
/** `null`: the file dialog (no `path`) was cancelled (A-56). */
export const StudioAttachResultSchema = z
  .strictObject({
    assetId: z.string(),
    kind: StudioReferenceKindSchema,
    width: z.number().int().optional(),
    height: z.number().int().optional(),
    durationMs: z.number().int().optional(),
  })
  .nullable();

/** `studio.favorite`: favorites is a separate boolean, not a type (H12). */
export const StudioFavoritePayloadSchema = z.strictObject({ takeId: UlidSchema, favorite: z.boolean() });
export const StudioFavoriteResultSchema = z.strictObject({});

/** `studio.retry`: Retry on Failed / Unknown cards; Unknown checks status first, never resubmits blindly (H14). */
export const StudioRetryPayloadSchema = z.strictObject({ takeId: UlidSchema });
export const StudioRetryResultSchema = z.strictObject({});

declare module "./map" {
  interface CommandMap {
    "studio.generate": { payload: z.input<typeof StudioGeneratePayloadSchema>; result: z.output<typeof StudioGenerateResultSchema> };
    "studio.attach": { payload: z.input<typeof StudioAttachPayloadSchema>; result: z.output<typeof StudioAttachResultSchema> };
    "studio.favorite": { payload: z.input<typeof StudioFavoritePayloadSchema>; result: z.output<typeof StudioFavoriteResultSchema> };
    "studio.retry": { payload: z.input<typeof StudioRetryPayloadSchema>; result: z.output<typeof StudioRetryResultSchema> };
  }
}

defineCommandSchemas({
  "studio.generate": { payload: StudioGeneratePayloadSchema, result: StudioGenerateResultSchema },
  "studio.attach": { payload: StudioAttachPayloadSchema, result: StudioAttachResultSchema },
  "studio.favorite": { payload: StudioFavoritePayloadSchema, result: StudioFavoriteResultSchema },
  "studio.retry": { payload: StudioRetryPayloadSchema, result: StudioRetryResultSchema },
});
