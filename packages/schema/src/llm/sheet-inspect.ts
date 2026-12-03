// `sheet.inspect` step output (DL-98): Claude looks at one sheet take and lists issues and suggestions.
import * as z from "zod";
import { IssueCategorySchema } from "../issue";

export const SheetInspectIssueSchema = z.strictObject({
  category: IssueCategorySchema,
  severity: z.enum(["low", "medium", "high"]),
  note: z.string(),
  region: z.string().optional(),
});
export const SheetInspectOutputSchema = z.strictObject({
  issues: z.array(SheetInspectIssueSchema),
  suggestions: z.array(z.string()),
});
export type SheetInspectOutput = z.infer<typeof SheetInspectOutputSchema>;
