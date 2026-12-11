import * as z from "zod";
import { defineCommandSchemas } from "./map";

/** `media.reveal {assetId}` (03 §3): show the asset's original file in the OS file manager. The engine resolves the path; the renderer never sees it. */
export const MediaRevealPayloadSchema = z.strictObject({ assetId: z.string().min(1) });
export const MediaRevealResultSchema = z.strictObject({});

/**
 * `media.import {kind, role, target, path?}` (03 §3, 10 §6, V14-T06): copy a picked file untouched into the film and attach
 * it as a take of a video card (`{cardId}`) or a reference of a shot (`{shotId}`). A `{lookId}` target (an image, role `reference`) appends the asset to the look's `references_json` (V14-T18). An `{editor: true}` target (an image or audio file, role `reference`; audio is allowed only here, E5-T04b, A-E5-8) stores the import and attaches it to nothing (E6-T03, A-E6-8).
 * Without `path` the engine opens the host file dialog; a cancelled dialog answers `assetId: null`.
 */
export const MediaImportPayloadSchema = z.strictObject({
  kind: z.enum(["video", "image", "audio"]),
  role: z.enum(["take", "reference"]),
  target: z.union([
    z.strictObject({ cardId: z.string().min(1) }),
    z.strictObject({ lookId: z.string().min(1) }),
    z.strictObject({ shotId: z.string().min(1) }),
    z.strictObject({ editor: z.literal(true) }),
  ]),
  path: z.string().min(1).optional(),
});
export const MediaImportResultSchema = z.strictObject({ assetId: z.string().nullable(), takeId: z.string().optional(), durationMs: z.number().optional(), name: z.string().optional() });

declare module "./map" {
  interface CommandMap {
    "media.import": {
      payload: z.input<typeof MediaImportPayloadSchema>;
      result: z.output<typeof MediaImportResultSchema>;
    };
    "media.reveal": {
      payload: z.input<typeof MediaRevealPayloadSchema>;
      result: z.output<typeof MediaRevealResultSchema>;
    };
  }
}

defineCommandSchemas({
  "media.import": { payload: MediaImportPayloadSchema, result: MediaImportResultSchema },
  "media.reveal": { payload: MediaRevealPayloadSchema, result: MediaRevealResultSchema },
});
