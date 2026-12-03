// Wire shape of a pre-flight finding (05 §8; Q-2-49). The core type `PreflightIssue` (core/providers/types.ts) stays.
import * as z from "zod";

export const PreflightIssueSchema = z.strictObject({
  ruleId: z.string(),
  severity: z.enum(["block", "warn"]),
  message: z.string(),
  /** Present for `set` rules: values the caller should apply to the request params. */
  set: z.record(z.string(), z.unknown()).optional(),
});
export type PreflightIssueDto = z.output<typeof PreflightIssueSchema>;
