import * as z from "zod";
import { UlidSchema } from "../ids";
import { defineCommandSchemas } from "./map";

/** Export formats (A-V16-T07-1): clip formats per 10 §8, timeline formats per 10 §8 Timeline. */
export const EXPORT_CLIP_FORMATS = ["mp4_h264", "mp4_h265", "mov_prores_422", "mov_prores_422_hq"] as const;
export const EXPORT_TIMELINE_FORMATS = ["edl", "fcpxml"] as const;
export const ExportClipFormatSchema = z.enum(EXPORT_CLIP_FORMATS);
export const ExportTimelineFormatSchema = z.enum(EXPORT_TIMELINE_FORMATS);

export const ExportScopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("project") }),
  z.strictObject({ kind: z.literal("scenes"), sceneIds: z.array(UlidSchema).min(1) }),
  z.strictObject({ kind: z.literal("selection"), cardIds: z.array(UlidSchema).min(1) }),
]);
export type ExportScope = z.infer<typeof ExportScopeSchema>;

export const ExportTakesPayloadSchema = z.strictObject({ scope: ExportScopeSchema, format: ExportClipFormatSchema, destination: z.string().min(1).optional() });
export const ExportTimelinePayloadSchema = z.strictObject({ format: ExportTimelineFormatSchema, scope: ExportScopeSchema, destination: z.string().min(1).optional() });
/** `export.editor` (A-E4-2): export the edited timeline as one file; `path` says whether the engine cuts and joins (fast) or the renderer streams frames (render). */
export const ExportEditorPayloadSchema = z.strictObject({ format: ExportClipFormatSchema, destination: z.string().min(1).optional() });
export const ExportEditorResultSchema = z.strictObject({ exportId: z.string(), path: z.enum(["fast", "render"]) });
export const ExportCancelPayloadSchema = z.strictObject({ exportId: z.string().min(1) });
export const ExportRetryDeliveryPayloadSchema = z.strictObject({ exportId: z.string().min(1), destination: z.string().min(1).optional() });
export const ExportRetryDeliveryResultSchema = z.strictObject({});
export const ExportStartResultSchema = z.strictObject({ exportId: z.string() });
export const ExportCancelResultSchema = z.strictObject({});
/** `export.reveal` (A-V16-T03-1): show a done job's delivered folder in the OS file manager; the engine resolves the path. */
export const ExportRevealPayloadSchema = z.strictObject({ exportId: z.string().min(1) });
export const ExportRevealResultSchema = z.strictObject({});

export const ExportChooseDestinationPayloadSchema = z.strictObject({});
export const ExportChooseDestinationResultSchema = z.strictObject({ path: z.string().min(1).nullable() });

declare module "./map" {
  interface CommandMap {
    "export.takes": { payload: z.input<typeof ExportTakesPayloadSchema>; result: z.output<typeof ExportStartResultSchema> };
    "export.timeline": { payload: z.input<typeof ExportTimelinePayloadSchema>; result: z.output<typeof ExportStartResultSchema> };
    "export.editor": { payload: z.input<typeof ExportEditorPayloadSchema>; result: z.output<typeof ExportEditorResultSchema> };
    "export.chooseDestination": { payload: z.input<typeof ExportChooseDestinationPayloadSchema>; result: z.output<typeof ExportChooseDestinationResultSchema> };
    "export.retryDelivery": { payload: z.input<typeof ExportRetryDeliveryPayloadSchema>; result: z.output<typeof ExportRetryDeliveryResultSchema> };
    "export.cancel": { payload: z.input<typeof ExportCancelPayloadSchema>; result: z.output<typeof ExportCancelResultSchema> };
    "export.reveal": { payload: z.input<typeof ExportRevealPayloadSchema>; result: z.output<typeof ExportRevealResultSchema> };
  }
}

defineCommandSchemas({
  "export.takes": { payload: ExportTakesPayloadSchema, result: ExportStartResultSchema },
  "export.timeline": { payload: ExportTimelinePayloadSchema, result: ExportStartResultSchema },
  "export.editor": { payload: ExportEditorPayloadSchema, result: ExportEditorResultSchema },
  "export.chooseDestination": { payload: ExportChooseDestinationPayloadSchema, result: ExportChooseDestinationResultSchema },
  "export.retryDelivery": { payload: ExportRetryDeliveryPayloadSchema, result: ExportRetryDeliveryResultSchema },
  "export.cancel": { payload: ExportCancelPayloadSchema, result: ExportCancelResultSchema },
  "export.reveal": { payload: ExportRevealPayloadSchema, result: ExportRevealResultSchema },
});
