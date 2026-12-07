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
/** `skill.import`: one folder picked with `app.pickDirectory`; refusals carry the 11 §4 code in `providerCode`. */
export const SkillImportPayloadSchema = z.strictObject({ path: z.string().min(1) });
export const SkillImportResultSchema = z.strictObject({ name: z.string() });
export const SkillDeletePayloadSchema = z.strictObject({ name: Name });
export const SkillDeleteResultSchema = z.strictObject({ name: z.string() });
export const SkillSetEnabledPayloadSchema = z.strictObject({ name: Name, enabled: z.boolean() });
export const SkillSetEnabledResultSchema = z.strictObject({ name: z.string(), enabled: z.boolean() });
/** `skill.select`: saves a picker's selection (11 §5). With `projectId` + `targetId` it goes to the project `kv`; with neither, to the Home app setting (`stepId` `studio.refinePrompt`). */
export const SkillSelectPayloadSchema = z.strictObject({
  projectId: z.string().optional(),
  targetId: z.string().optional(),
  stepId: Name,
  names: z.array(Name),
});
export const SkillSelectResultSchema = z.strictObject({ names: z.array(z.string()) });

/** FB4-T02 (DL-137 (3), 18 §6): the From Claude Code index. Counts are effective relevance (override applied). */
export const SkillCountsSchema = z.strictObject({ relevant: z.number().int(), hidden: z.number().int(), pending: z.number().int() });
export const SkillSourceStatusSchema = z.strictObject({ id: z.string(), displayName: z.string(), status: z.enum(["ok", "not_available"]) });
export const SkillScanPayloadSchema = z.strictObject({ refresh: z.boolean().optional() });
export const SkillScanResultSchema = z.strictObject({ counts: SkillCountsSchema, sources: z.array(SkillSourceStatusSchema) });
export const SkillSetRelevancePayloadSchema = z.strictObject({ id: z.string().min(1), override: z.enum(["show", "hide"]).nullable() });
export const SkillSetRelevanceResultSchema = z.strictObject({ id: z.string() });

/** FB4-T05 (DL-137 (5), 18 §6 "Add"): copies From Claude Code skills into the store through the 11 §4 checks. One refusal never stops the other ids. */
export const SkillAddFromClaudePayloadSchema = z.strictObject({ ids: z.array(z.string().min(1)).min(1).max(200) });
export const SkillAddFromClaudeResultSchema = z.strictObject({
  added: z.array(z.strictObject({ id: z.string(), name: z.string() })),
  refused: z.array(z.strictObject({ id: z.string(), name: z.string().nullable(), code: z.string() })),
});

declare module "./map" {
  interface CommandMap {
    "skill.save": { payload: z.input<typeof SkillSavePayloadSchema>; result: z.output<typeof SkillSaveResultSchema> };
    "skill.duplicate": { payload: z.input<typeof SkillDuplicatePayloadSchema>; result: z.output<typeof SkillDuplicateResultSchema> };
    "skill.import": { payload: z.input<typeof SkillImportPayloadSchema>; result: z.output<typeof SkillImportResultSchema> };
    "skill.delete": { payload: z.input<typeof SkillDeletePayloadSchema>; result: z.output<typeof SkillDeleteResultSchema> };
    "skill.setEnabled": { payload: z.input<typeof SkillSetEnabledPayloadSchema>; result: z.output<typeof SkillSetEnabledResultSchema> };
    "skill.select": { payload: z.input<typeof SkillSelectPayloadSchema>; result: z.output<typeof SkillSelectResultSchema> };
    "skill.scan": { payload: z.input<typeof SkillScanPayloadSchema>; result: z.output<typeof SkillScanResultSchema> };
    "skill.setRelevance": { payload: z.input<typeof SkillSetRelevancePayloadSchema>; result: z.output<typeof SkillSetRelevanceResultSchema> };
    "skill.addFromClaude": { payload: z.input<typeof SkillAddFromClaudePayloadSchema>; result: z.output<typeof SkillAddFromClaudeResultSchema> };
  }
}

defineCommandSchemas({
  "skill.save": { payload: SkillSavePayloadSchema, result: SkillSaveResultSchema },
  "skill.duplicate": { payload: SkillDuplicatePayloadSchema, result: SkillDuplicateResultSchema },
  "skill.import": { payload: SkillImportPayloadSchema, result: SkillImportResultSchema },
  "skill.delete": { payload: SkillDeletePayloadSchema, result: SkillDeleteResultSchema },
  "skill.setEnabled": { payload: SkillSetEnabledPayloadSchema, result: SkillSetEnabledResultSchema },
  "skill.select": { payload: SkillSelectPayloadSchema, result: SkillSelectResultSchema },
  "skill.scan": { payload: SkillScanPayloadSchema, result: SkillScanResultSchema },
  "skill.setRelevance": { payload: SkillSetRelevancePayloadSchema, result: SkillSetRelevanceResultSchema },
  "skill.addFromClaude": { payload: SkillAddFromClaudePayloadSchema, result: SkillAddFromClaudeResultSchema },
});
