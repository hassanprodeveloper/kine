import * as z from "zod";

/** app.db `settings` keys (Q-1-17, Q-1-18, Q-1-27; 08 §1/§3/§4; 13 §2 step 4). No `inheritAuthEnv` (DL-28). */
export const ClaudeCliSettingsSchema = z.object({
  path: z.string().default(""),
  model: z.string().default(""),
  effort: z.string().default(""),
  inheritUserConfig: z.boolean().default(false),
  configDir: z.string().default(""),
});
export type ClaudeCliSettings = z.infer<typeof ClaudeCliSettingsSchema>;

/** Cached backend detection result (08 §1 "Result cached in app.db.settings"). */
export const LlmStatusCacheSchema = z
  .object({
    backend: z.string(),
    installed: z.boolean(),
    version: z.string().nullable().optional(),
    auth: z.enum(["signed_in", "signed_out", "limited", "not_required"]),
    authMethod: z.string().nullable().optional(),
    resetAt: z.number().nullable().optional(),
    isDefault: z.boolean(),
  })
  .nullable();

export const DefaultsSchema = z.object({
  imageModel: z.string().nullable().default(null),
  videoModel: z.string().nullable().default(null),
  aspect: z.string().nullable().default(null),
  resolution: z.string().nullable().default(null),
  duration: z.number().nullable().default(null),
  draft: z.boolean().default(false),
});

/** Per-bucket latency EWMA, seconds, keyed `<modelId>|<resolution>|<bucket>` (Q-1-18). */
export const LatencyEwmaSchema = z.record(z.string(), z.number());

export const AppSettingsSchemas = {
  "llm.default": z.literal("claude-cli").default("claude-cli"),
  "llm.claude-cli": ClaudeCliSettingsSchema.default(() => ClaudeCliSettingsSchema.parse({})),
  "llm.status": LlmStatusCacheSchema.default(null),
  projectsRoot: z.string().nullable().default(null),
  defaults: DefaultsSchema.default(() => DefaultsSchema.parse({})),
  "onboarding.completedAt": z.number().nullable().default(null),
  "dev.flags": z.record(z.string(), z.boolean()).default({}),
  "tracker.latencyEwma": LatencyEwmaSchema.default({}),
} as const;

export type AppSettingsKey = keyof typeof AppSettingsSchemas;
export type AppSettingsMap = { [K in AppSettingsKey]: z.output<(typeof AppSettingsSchemas)[K]> };
export const APP_SETTINGS_KEYS = Object.keys(AppSettingsSchemas) as AppSettingsKey[];

/** Whole-settings object (snapshot shape): every key with its default applied. */
export const AppSettingsSchema = z.object(AppSettingsSchemas);
export type AppSettings = z.output<typeof AppSettingsSchema>;
