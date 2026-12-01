import * as z from "zod";
import { defineQuerySchemas } from "./map";

/** `skill.list`: every skill, newest first (11 §4). `addedAt` is `skills.added` or the folder mtime. */
export const SkillListPayloadSchema = z.strictObject({});
export const SkillListResultSchema = z.array(
  z.strictObject({
    name: z.string(),
    description: z.string(),
    instructions: z.string(),
    builtIn: z.boolean(),
    enabled: z.boolean(),
    addedAt: z.string(),
  }),
);

declare module "./map" {
  interface QueryMap {
    "skill.list": { payload: z.input<typeof SkillListPayloadSchema>; result: z.output<typeof SkillListResultSchema> };
  }
}

defineQuerySchemas({ "skill.list": { payload: SkillListPayloadSchema, result: SkillListResultSchema } });
