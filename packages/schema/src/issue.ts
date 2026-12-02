// DL-100: issue categories, defined once (S19 inspect, S20 issues, S21 lessons reuse this list).
import * as z from "zod";

export const ISSUE_CATEGORIES = [
  "character_inconsistency",
  "outfit_or_prop_drift",
  "missing_object",
  "extra_object",
  "composition",
  "camera_motion",
  "anatomy_artifact",
  "visual_artifact",
  "style_drift",
  "text_or_watermark",
  "prompt_ambiguity",
  "model_limit",
] as const;
export const IssueCategorySchema = z.enum(ISSUE_CATEGORIES);
export type IssueCategory = z.infer<typeof IssueCategorySchema>;
