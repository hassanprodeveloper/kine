// `take.revise` step output (DL-99, 08 §7): only the parts the issues name change; `prompt` or `spec` carries them.
import * as z from "zod";

export const TakeReviseOutputSchema = z
  .strictObject({
    prompt: z.string().min(1).optional(),
    spec: z.record(z.string(), z.unknown()).optional(),
    changeNote: z.string(),
  })
  .refine((v) => v.prompt !== undefined || v.spec !== undefined, { message: "prompt or spec is required" });
export type TakeReviseOutput = z.infer<typeof TakeReviseOutputSchema>;
