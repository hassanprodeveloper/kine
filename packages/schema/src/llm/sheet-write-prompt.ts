// `sheet.writePrompt` contract (08 §7, S4-T03, W11/W12): Claude writes the prompt of one sheet (a variant of a subject)
// from its name, description, reference images and skills. The node's locked variants travel in the input (attached
// automatically). Every object closed, like the other steps.
import * as z from "zod";

export const SheetWritePromptInputSchema = z.strictObject({
  /** The subject's node: the run is recorded on it. */
  nodeId: z.string(),
  subjectId: z.string(),
  kind: z.enum(["character", "prop", "location"]),
  subjectName: z.string(),
  name: z.string(),
  description: z.string(),
  /** The asset's design card text (V4-T01), built by `designCardText`; empty when nothing is written. */
  designCard: z.string(),
  /** Per-type output wording (W11): which views the sheet shows. */
  outputSpec: z.string(),
  /** `16:9` for a location, else null; the size itself comes from the model manifest params. */
  aspectRatio: z.string().nullable(),
  /** Reference images picked for this variant (project-relative paths). */
  references: z.array(z.strictObject({ relPath: z.string(), mime: z.string() })),
  /** The subject's locked variants, attached automatically (name + sheet path). */
  lockedVariants: z.array(z.strictObject({ name: z.string(), relPath: z.string(), mime: z.string() })),
  /** The project style block and lock line (DL-104), null when the policy `inAssetImages` is off or none is set. */
  style: z.string().nullable(),
  skillIds: z.array(z.string()),
  /** DL-98 (3): `revise` writes a delta prompt from `primary` (the source take, attached first). Absent = a new sheet. An extension is a revise with the extend instruction (sheet.revise `mode: extend` stays on the command), so the step has no `extend` mode. */
  mode: z.enum(["new", "revise"]).optional(),
  primary: z.strictObject({ relPath: z.string(), mime: z.string() }).optional(),
  instruction: z.string().optional(),
  issueIds: z.array(z.string()).optional(),
});
export type SheetWritePromptInput = z.infer<typeof SheetWritePromptInputSchema>;

export const SheetWritePromptOutputSchema = z.strictObject({ prompt: z.string().trim().min(1) });
export type SheetWritePromptOutput = z.infer<typeof SheetWritePromptOutputSchema>;
