// style.candidates query (DL-111): ready image assets of the open film the user can lock as the style image.
import * as z from "zod";
import { defineQuerySchemas } from "./map";

export const StyleCandidatesPayloadSchema = z.strictObject({});
export const StyleCandidatesResultSchema = z.strictObject({
  assets: z.array(z.strictObject({ id: z.string().min(1), createdAt: z.number(), width: z.number().nullable(), height: z.number().nullable() })),
});

declare module "./map" {
  interface QueryMap {
    "style.candidates": { payload: z.input<typeof StyleCandidatesPayloadSchema>; result: z.output<typeof StyleCandidatesResultSchema> };
  }
}

defineQuerySchemas({
  "style.candidates": { payload: StyleCandidatesPayloadSchema, result: StyleCandidatesResultSchema },
});
