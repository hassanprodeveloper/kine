import * as z from "zod";
import { defineCommandSchemas } from "./map";

/** `media.reveal {assetId}` (03 §3): show the asset's original file in the OS file manager. The engine resolves the path; the renderer never sees it. */
export const MediaRevealPayloadSchema = z.strictObject({ assetId: z.string().min(1) });
export const MediaRevealResultSchema = z.strictObject({});

declare module "./map" {
  interface CommandMap {
    "media.reveal": {
      payload: z.input<typeof MediaRevealPayloadSchema>;
      result: z.output<typeof MediaRevealResultSchema>;
    };
  }
}

defineCommandSchemas({
  "media.reveal": { payload: MediaRevealPayloadSchema, result: MediaRevealResultSchema },
});
