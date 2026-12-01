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

/** `skill.selection`: the saved picker selection for a step (11 §5); `[]` when none. */
export const SkillSelectionPayloadSchema = z.strictObject({ projectId: z.string().optional(), targetId: z.string().optional(), stepId: z.string().min(1) });
export const SkillSelectionResultSchema = z.strictObject({ names: z.array(z.string()) });

declare module "./map" {
  interface QueryMap {
    "skill.list": { payload: z.input<typeof SkillListPayloadSchema>; result: z.output<typeof SkillListResultSchema> };
    "skill.selection": { payload: z.input<typeof SkillSelectionPayloadSchema>; result: z.output<typeof SkillSelectionResultSchema> };
  }
}

defineQuerySchemas({
  "skill.list": { payload: SkillListPayloadSchema, result: SkillListResultSchema },
  "skill.selection": { payload: SkillSelectionPayloadSchema, result: SkillSelectionResultSchema },
});
