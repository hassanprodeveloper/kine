// `take.analyzeIssue` step output (DL-99, 08 §7): Claude turns a reported note into structured issues.
import * as z from "zod";
import { IssueCategorySchema, IssueSeveritySchema, LikelyCauseSchema } from "../issue";

export const TakeAnalyzeIssueItemSchema = z.strictObject({
  category: IssueCategorySchema,
  severity: IssueSeveritySchema,
  description: z.string(),
  fixInstruction: z.string(),
  likelyCause: LikelyCauseSchema,
});
export const TakeAnalyzeIssueOutputSchema = z.strictObject({
  issues: z.array(TakeAnalyzeIssueItemSchema),
  summary: z.string(),
});
export type TakeAnalyzeIssueOutput = z.infer<typeof TakeAnalyzeIssueOutputSchema>;
