import * as z from "zod";
import { IdeaRowSchema } from "../entities";
import { defineEventSchemas } from "./map";

/** `idea.upserted` (03 §2): the idea row fields, changed only. `node_id` is always present so the renderer can key by node. */
export const IdeaUpsertedSchema = IdeaRowSchema.omit({ id: true }).partial().required({ node_id: true });

declare module "./map" {
  interface EventMap {
    "idea.upserted": z.infer<typeof IdeaUpsertedSchema>;
  }
}
defineEventSchemas({ "idea.upserted": IdeaUpsertedSchema });
