import * as z from "zod";

// V14-T05: the Idea node (02 §3 `idea`, 08 §7 `idea.expand`, `script.write`).
/** One act of the expansion. */
export const IdeaActSchema = z.strictObject({ name: z.string().trim().min(1).max(120), summary: z.string().trim().min(1).max(600) });
export type IdeaAct = z.output<typeof IdeaActSchema>;

/** The premise fields the user fills in. Every field is optional text except the premise itself. */
export const IdeaPremiseSchema = z.strictObject({
  premise: z.string(),
  genre: z.string().nullable(),
  tone: z.string().nullable(),
  targetLengthMin: z.number().int().positive().nullable(),
  audience: z.string().nullable(),
});
export type IdeaPremise = z.output<typeof IdeaPremiseSchema>;

/** `idea.expand` step input: the premise and the names of the skills the user picked. */
export const IdeaExpandInputSchema = z.strictObject({ nodeId: z.string(), ideaId: z.string(), premise: IdeaPremiseSchema, skills: z.array(z.string()) });
export type IdeaExpandInput = z.output<typeof IdeaExpandInputSchema>;

export const IdeaExpandOutputSchema = z.strictObject({
  logline: z.string().trim().min(1).max(400),
  synopsis: z.string().trim().min(1).max(4000),
  acts: z.array(IdeaActSchema).min(1).max(12),
});
export type IdeaExpandOutput = z.output<typeof IdeaExpandOutputSchema>;

/** `script.write` step input: the idea with its expansion. */
export const ScriptWriteInputSchema = z.strictObject({
  nodeId: z.string(),
  ideaId: z.string(),
  premise: IdeaPremiseSchema,
  logline: z.string().nullable(),
  synopsis: z.string().nullable(),
  acts: z.array(IdeaActSchema),
  skills: z.array(z.string()),
});
export type ScriptWriteInput = z.output<typeof ScriptWriteInputSchema>;

export const ScriptWriteOutputSchema = z.strictObject({ title: z.string().trim().min(1).max(200), markdown: z.string().trim().min(1) });
export type ScriptWriteOutput = z.output<typeof ScriptWriteOutputSchema>;
