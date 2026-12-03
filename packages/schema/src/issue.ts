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

// DL-99: where the problem likely comes from, and who found it.
export const LIKELY_CAUSES = ["prompt", "reference", "model_limit", "random"] as const;
export const LikelyCauseSchema = z.enum(LIKELY_CAUSES);
export type LikelyCause = z.infer<typeof LikelyCauseSchema>;
export const ISSUE_SOURCES = ["user", "inspect", "review"] as const;
export const IssueSourceSchema = z.enum(ISSUE_SOURCES);
export type IssueSource = z.infer<typeof IssueSourceSchema>;
export const ISSUE_SEVERITIES = ["low", "medium", "high"] as const;
export const IssueSeveritySchema = z.enum(ISSUE_SEVERITIES);

/** Optional point the user pinned on the output (a video frame, a place on the image; x and y are 0..1). */
export const PinSchema = z.strictObject({
  frameMs: z.number().int().min(0).optional(),
  x: z.number().min(0).max(1).optional(),
  y: z.number().min(0).max(1).optional(),
});
export type Pin = z.infer<typeof PinSchema>;

/** One `issue` row (02, DL-99), as the query returns it. */
export const IssueSchema = z.strictObject({
  id: z.string(),
  takeId: z.string(),
  cardKind: z.string(),
  modelId: z.string().nullable(),
  subjectIds: z.array(z.string()),
  category: IssueCategorySchema.nullable(),
  severity: IssueSeveritySchema.nullable(),
  description: z.string().nullable(),
  fixInstruction: z.string().nullable(),
  likelyCause: LikelyCauseSchema.nullable(),
  source: IssueSourceSchema,
  note: z.string().nullable(),
  pin: PinSchema.nullable(),
  resolvedByTakeId: z.string().nullable(),
  lessonId: z.string().nullable(),
  createdAt: z.number(),
});
export type Issue = z.infer<typeof IssueSchema>;
