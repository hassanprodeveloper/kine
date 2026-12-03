import * as z from "zod";
import { UlidSchema } from "../ids";
import { IdeaPremiseSchema } from "../idea";
import { defineCommandSchemas } from "./map";

// Idea commands (03 §3 `idea`; V14-T05). The row's step `script.write` runs under the command `script.generate`.
/** Without `ideaId` the command creates the Idea node and its row (node first, 04 §2); with it, it edits that idea. */
export const IdeaUpdatePayloadSchema = z.strictObject({ ideaId: UlidSchema.optional(), premise: IdeaPremiseSchema.partial() });
export const IdeaResultSchema = z.strictObject({ ideaId: UlidSchema, nodeId: UlidSchema });
const SkillNames = z.array(z.string().min(1)).max(50).optional();
export const IdeaExpandPayloadSchema = z.strictObject({ ideaId: UlidSchema, skills: SkillNames });
export const IdeaSkipPayloadSchema = z.strictObject({ ideaId: UlidSchema.optional() });
export const IdeaSkipResultSchema = z.strictObject({ scriptNodeId: UlidSchema });
export const ScriptGeneratePayloadSchema = z.strictObject({ ideaId: UlidSchema, skills: SkillNames });
export const ScriptGenerateResultSchema = z.strictObject({ versionId: UlidSchema });

declare module "./map" {
  interface CommandMap {
    "idea.update": { payload: z.input<typeof IdeaUpdatePayloadSchema>; result: z.output<typeof IdeaResultSchema> };
    "idea.expand": { payload: z.input<typeof IdeaExpandPayloadSchema>; result: z.output<typeof IdeaResultSchema> };
    "idea.skip": { payload: z.input<typeof IdeaSkipPayloadSchema>; result: z.output<typeof IdeaSkipResultSchema> };
    "script.generate": { payload: z.input<typeof ScriptGeneratePayloadSchema>; result: z.output<typeof ScriptGenerateResultSchema> };
  }
}

defineCommandSchemas({
  "idea.update": { payload: IdeaUpdatePayloadSchema, result: IdeaResultSchema },
  "idea.expand": { payload: IdeaExpandPayloadSchema, result: IdeaResultSchema },
  "idea.skip": { payload: IdeaSkipPayloadSchema, result: IdeaSkipResultSchema },
  "script.generate": { payload: ScriptGeneratePayloadSchema, result: ScriptGenerateResultSchema },
});
