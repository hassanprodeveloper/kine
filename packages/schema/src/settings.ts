import * as z from "zod";
import { LlmStatusSchema, LlmUsageLimitsSchema } from "./events/llm";

/** app.db `settings` keys (Q-1-17, Q-1-18, Q-1-27; 08 §1/§3/§4; 13 §2 step 4). No `inheritAuthEnv` (DL-28). */
export const ClaudeCliSettingsSchema = z.object({
  path: z.string().default(""),
  model: z.string().default(""),
  effort: z.string().default(""),
  inheritUserConfig: z.boolean().default(false),
  configDir: z.string().default(""),
});
export type ClaudeCliSettings = z.infer<typeof ClaudeCliSettingsSchema>;

/** Cached backend detection result (08 §1 "Result cached in app.db.settings") = the 03 §2 `llm.status` payload (Q-1-64, Q-1-73). */
export const LlmStatusCacheSchema = LlmStatusSchema.nullable();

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
  /** DL-81: the latest Claude Code usage reading; null until the first one. */
  "llm.usageLimits": LlmUsageLimitsSchema.nullable().default(null),
  defaults: DefaultsSchema.default(() => DefaultsSchema.parse({})),
  "onboarding.completedAt": z.number().nullable().default(null),
  "dev.flags": z.record(z.string(), z.boolean()).default({}),
  /** Model ids the user switched off in Providers → Models; hidden from every model menu (PV2). */
  "models.disabled": z.array(z.string()).default([]),
  /** Skill names switched off in Skills; dropped from every picker and run (11 §3, SK3). */
  "skills.disabled": z.array(z.string()).default([]),
  /** When each skill was created or duplicated (ISO time); orders the Skills list (11 §3). */
  "skills.added": z.record(z.string(), z.string()).default({}),
  /** FB4-T05 (DL-137 (5)): where each skill added from Claude Code came from and the hash of its SKILL.md then; drives "Update available" (11 §3). */
  "skills.imported": z.record(z.string(), z.strictObject({ from: z.string(), sha256: z.string() })).default({}),
  /** Home's Refine picker selection: skill names, newest first (11 §3, §5). */
  "skills.selection.studio.refinePrompt": z.array(z.string()).default([]),
  /** DL-82: the project screen's Outline aside and right slot are collapsed. */
  "ui.outlineCollapsed": z.boolean().default(false),
  "ui.rightPanelCollapsed": z.boolean().default(false),
  /** V14-T14: project ids open as title-bar tabs, in tab order (Q19). */
  "ui.openTabs": z.array(z.string()).default([]),
  /** DL-101 (1): the folder the user last delivered an export to; null until the first pick. */
  lastExportDir: z.string().nullable().default(null),
  "tracker.latencyEwma": LatencyEwmaSchema.default({}),
  /** V14-T09 (PL-22, Q-V14-7): LLM runner concurrency, integer 1–4; 2 is DL-27's queue. */
  "llm.concurrency": z.number().int().min(1).max(4).default(2),
  /** V15-T02 (DL-30, Q-V15-1): check GitHub Releases at start and every 6 h; on by default. */
  "updates.check": z.boolean().default(true),
  /** V15-T02: `latest` = stable releases only; `beta` also offers prereleases (spec 15 §4). */
  "updates.channel": z.enum(["latest", "beta"]).default("latest"),
  /** ModelArk project the asset library lives in; same on create and get (05 §8 "Scope"). Default UNVERIFIED (Q-2-67). */
  "provider.byteplus.assetProjectName": z.string().min(1).default("default"),
  /** `CreateAsset` rate tier: 3 / 120 / 300 per minute (R-P4, production-observed 2026-11-28; Q-2-67). */
  "provider.byteplus.assetTier": z.enum(["entry", "advanced", "premium"]).default("entry"),
} as const;

export type AppSettingsKey = keyof typeof AppSettingsSchemas;
export type AppSettingsMap = { [K in AppSettingsKey]: z.output<(typeof AppSettingsSchemas)[K]> };
export const APP_SETTINGS_KEYS = Object.keys(AppSettingsSchemas) as AppSettingsKey[];

/** Whole-settings object (snapshot shape): every key with its default applied. */
export const AppSettingsSchema = z.object(AppSettingsSchemas);
export type AppSettings = z.output<typeof AppSettingsSchema>;
