import * as z from "zod";

// V3 project fields (DL-104, DL-111): video type, preferences, benchmark, style policy and lock.
export const VIDEO_TYPES = ["short_video", "short_film", "drama_episode", "long_form_film", "music_video", "explainer_documentary", "custom"] as const;
export const VideoTypeSchema = z.enum(VIDEO_TYPES);
export type VideoType = z.output<typeof VideoTypeSchema>;

export const PREFERENCE_SOURCES = ["user", "default", "inferred"] as const;
export const PreferenceSourceSchema = z.enum(PREFERENCE_SOURCES);

export const PreferenceValueSchema = z.strictObject({ value: z.unknown(), source: PreferenceSourceSchema });
export type PreferenceValue = z.output<typeof PreferenceValueSchema>;

export const ProjectPreferencesSchema = z
  .strictObject({
    fields: z.record(z.string(), PreferenceValueSchema),
    custom: z.array(z.strictObject({ key: z.string().min(1), label: z.string(), value: PreferenceValueSchema })),
    profileOverrides: z.record(z.string(), z.unknown()),
  })
  .refine((p) => new Set(p.custom.map((c) => c.key)).size === p.custom.length, { path: ["custom"], message: "custom keys must be unique" });
export type ProjectPreferences = z.output<typeof ProjectPreferencesSchema>;

export const StylePolicySchema = z.strictObject({ inAssetImages: z.boolean(), inVideoPrompts: z.boolean() });
export type StylePolicy = z.output<typeof StylePolicySchema>;

/** Per-project prompt switches (V10-T06, DL-113 (2)): `settings_json.promptSwitches`; absent reads as both on. */
export const PromptSwitchesSchema = z.strictObject({ ownershipSentences: z.boolean(), constantsBlock: z.boolean() });
export type PromptSwitches = z.output<typeof PromptSwitchesSchema>;
export const DEFAULT_PROMPT_SWITCHES: PromptSwitches = { ownershipSentences: true, constantsBlock: true };
/** Reads the parsed `project.settings_json`; anything unusable per key reads as on. */
export function parsePromptSwitches(settings: unknown): PromptSwitches {
  const raw = typeof settings === "object" && settings !== null ? (settings as { promptSwitches?: unknown }).promptSwitches : undefined;
  const o = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  return {
    ownershipSentences: o.ownershipSentences !== false,
    constantsBlock: o.constantsBlock !== false,
  };
}

export const STYLE_AXES = ["lens", "light", "palette", "filmLook", "texture", "pace"] as const;
export const StyleAxisSchema = z.enum(STYLE_AXES);
export const StyleAxesSchema = z.strictObject({
  lens: z.string().max(120),
  light: z.string().max(120),
  palette: z.string().max(120),
  filmLook: z.string().max(120),
  texture: z.string().max(120),
  pace: z.string().max(120),
});
export type StyleAxes = z.output<typeof StyleAxesSchema>;
/** Stored `project.style_lock_json` (spec 02, DL-104): the approved test image plus the axis words, versioned. */
export const StyleLockSchema = z.strictObject({
  version: z.number().int().min(1),
  imageAssetId: z.string().min(1),
  axes: StyleAxesSchema,
  lockedAt: z.number().int(),
});
export type StyleLock = z.output<typeof StyleLockSchema>;

export const BenchmarkSchema = z.strictObject({ learn: z.string(), avoid: z.string() });
export type Benchmark = z.output<typeof BenchmarkSchema>;

export const DEFAULT_PREFERENCES: ProjectPreferences = { fields: {}, custom: [], profileOverrides: {} };
export const DEFAULT_STYLE_POLICY: StylePolicy = { inAssetImages: true, inVideoPrompts: true };

function lenient<T extends z.ZodType>(schema: T, text: string | null): z.output<T> | undefined {
  if (text === null || text === "") return undefined;
  try {
    const r = schema.safeParse(JSON.parse(text));
    return r.success ? r.data : undefined;
  } catch {
    return undefined;
  }
}
/** Column readers: bad or empty JSON yields the default instead of an error. */
export const parsePreferencesJson = (text: string | null): ProjectPreferences => lenient(ProjectPreferencesSchema, text) ?? { ...DEFAULT_PREFERENCES };
export const parseStylePolicyJson = (text: string | null): StylePolicy => lenient(StylePolicySchema, text) ?? { ...DEFAULT_STYLE_POLICY };
export const parseStyleLockJson = (text: string | null): StyleLock | null => lenient(StyleLockSchema, text) ?? null;
export const parseBenchmarkJson = (text: string | null): Benchmark | null => lenient(BenchmarkSchema, text) ?? null;
