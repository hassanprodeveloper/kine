import * as z from "zod";
import { SkillCountsSchema } from "../commands/skill";
import { defineEventSchemas } from "./map";

/** `skill.index.updated` (DL-137 (3), 03 §5): the scan started or ended, or an override changed; `counts` are effective values. */
export const SkillIndexUpdatedSchema = z.strictObject({ scanning: z.boolean(), counts: SkillCountsSchema });

declare module "./map" {
  interface EventMap {
    "skill.index.updated": z.infer<typeof SkillIndexUpdatedSchema>;
  }
}
defineEventSchemas({ "skill.index.updated": SkillIndexUpdatedSchema });
