import * as z from "zod";
import { SkillSourceStatusSchema } from "../commands/skill";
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

/** `skill.sources` (DL-137 (3), 03 §4): the From Claude Code rows with effective `relevance`; never scans. `added` and `updateAvailable` are `false` until FB4-T05. */
export const SkillSourcesPayloadSchema = z.strictObject({});
export const SkillSourcesResultSchema = z.strictObject({
  skills: z.array(
    z.strictObject({
      id: z.string(),
      name: z.string(),
      description: z.string(),
      plugin: z.string().nullable(),
      relevance: z.enum(["pending", "relevant", "hidden"]),
      reason: z.string().nullable(),
      override: z.enum(["show", "hide"]).nullable(),
      added: z.boolean(),
      updateAvailable: z.boolean(),
    }),
  ),
  sources: z.array(SkillSourceStatusSchema),
});

declare module "./map" {
  interface QueryMap {
    "skill.list": { payload: z.input<typeof SkillListPayloadSchema>; result: z.output<typeof SkillListResultSchema> };
    "skill.selection": { payload: z.input<typeof SkillSelectionPayloadSchema>; result: z.output<typeof SkillSelectionResultSchema> };
    "skill.sources": { payload: z.input<typeof SkillSourcesPayloadSchema>; result: z.output<typeof SkillSourcesResultSchema> };
  }
}

defineQuerySchemas({
  "skill.list": { payload: SkillListPayloadSchema, result: SkillListResultSchema },
  "skill.selection": { payload: SkillSelectionPayloadSchema, result: SkillSelectionResultSchema },
  "skill.sources": { payload: SkillSourcesPayloadSchema, result: SkillSourcesResultSchema },
});
