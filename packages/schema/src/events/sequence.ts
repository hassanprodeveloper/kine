import * as z from "zod";
import { defineEventSchemas } from "./map";

/** DL-106 / DL-V5-T09: the sequence row fields, changed only; the entity id is the sequence id. */
export const SequenceUpsertedSchema = z.strictObject({
  ord: z.number().int().optional(),
  title: z.string().optional(),
  act_label: z.string().nullable().optional(),
  summary: z.string().optional(),
  status: z.enum(["draft", "approved"]).optional(),
});

export const SequenceRemovedSchema = z.strictObject({});

declare module "./map" {
  interface EventMap {
    "sequence.upserted": z.infer<typeof SequenceUpsertedSchema>;
    "sequence.removed": z.infer<typeof SequenceRemovedSchema>;
  }
}
defineEventSchemas({ "sequence.upserted": SequenceUpsertedSchema, "sequence.removed": SequenceRemovedSchema });
