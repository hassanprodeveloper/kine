import * as z from "zod";
import { defineCommandSchemas } from "./map";

/** Skill store commands (11 §4, DL-68). Names are folder names; validation codes come back as `invalid_request` with `providerCode` = the 11 §4 code. */
const Name = z.string().min(1).max(200);
export const SkillSavePayloadSchema = z.strictObject({
  name: Name,
  previousName: Name.optional(),
  description: z.string().max(10_000),
  instructions: z.string(),
});
export const SkillSaveResultSchema = z.strictObject({ name: z.string(), warnings: z.array(z.literal("body_long")) });
export const SkillDuplicatePayloadSchema = z.strictObject({ name: Name });
export const SkillDuplicateResultSchema = z.strictObject({ name: z.string() });
export const SkillDeletePayloadSchema = z.strictObject({ name: Name });
export const SkillDeleteResultSchema = z.strictObject({ name: z.string() });
export const SkillSetEnabledPayloadSchema = z.strictObject({ name: Name, enabled: z.boolean() });
export const SkillSetEnabledResultSchema = z.strictObject({ name: z.string(), enabled: z.boolean() });

declare module "./map" {
  interface CommandMap {
    "skill.save": { payload: z.input<typeof SkillSavePayloadSchema>; result: z.output<typeof SkillSaveResultSchema> };
    "skill.duplicate": { payload: z.input<typeof SkillDuplicatePayloadSchema>; result: z.output<typeof SkillDuplicateResultSchema> };
    "skill.delete": { payload: z.input<typeof SkillDeletePayloadSchema>; result: z.output<typeof SkillDeleteResultSchema> };
    "skill.setEnabled": { payload: z.input<typeof SkillSetEnabledPayloadSchema>; result: z.output<typeof SkillSetEnabledResultSchema> };
  }
}

defineCommandSchemas({
  "skill.save": { payload: SkillSavePayloadSchema, result: SkillSaveResultSchema },
  "skill.duplicate": { payload: SkillDuplicatePayloadSchema, result: SkillDuplicateResultSchema },
  "skill.delete": { payload: SkillDeletePayloadSchema, result: SkillDeleteResultSchema },
  "skill.setEnabled": { payload: SkillSetEnabledPayloadSchema, result: SkillSetEnabledResultSchema },
});
