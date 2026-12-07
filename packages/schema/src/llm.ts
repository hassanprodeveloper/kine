import * as z from "zod";
import { KineErrorSchema } from "./errors";
import { LLM_AUTH_METHODS, LLM_AUTH_STATES } from "./events/llm";

/** 08 "Interface (spec, not code)". */
export const LlmCapabilitiesSchema = z.object({
  structuredOutput: z.enum(["native-schema", "json-mode", "prompt-only"]),
  vision: z.boolean(),
  fileAccess: z.enum(["tool-read", "inline-only"]),
  sessions: z.boolean(),
  streaming: z.boolean(),
  effortLevels: z.array(z.string()).optional(),
  models: z.union([z.array(z.string()), z.literal("free-text")]),
  /** Display name per model id, from the backend's manifest (A-FB1-T01a-1). */
  modelLabels: z.record(z.string(), z.string()).optional(),
  maxInputTokens: z.number().optional(),
  usage: z.enum(["tokens", "cost-estimate", "none"]),
  /** How a film's turns share context: one backend session (`session`) or a replay of the journal (`replay`); spec 18 §4. */
  contextMode: z.enum(["session", "replay"]),
});
export type LlmCapabilities = z.infer<typeof LlmCapabilitiesSchema>;

export const LlmRequestSchema = z.object({
  stepId: z.string(),
  runId: z.string(),
  sessionId: z.string(),
  /** Follow-up turn of the film session: the backend continues session `resume` instead of starting `sessionId`. */
  resume: z.string().optional(),
  system: z.string(),
  user: z.string(),
  attachments: z.array(z.object({ relPath: z.string(), mime: z.string(), purpose: z.string() })),
  outputSchema: z.record(z.string(), z.unknown()),
  effort: z.string().optional(),
  model: z.string().optional(),
  /** Model and effort are the film brain's; the backend's app-wide settings do not override them (18 §2). */
  fromFilm: z.boolean().optional(),
  workingDir: z.string(),
  timeoutMs: z.number(),
  maxTurns: z.number().optional(),
  /** Resolved skills for this run, in picker order (11 §5, DL-68): enabled and existing only. */
  skills: z.array(z.object({ name: z.string(), body: z.string() })).optional(),
});
export type LlmRequest = z.infer<typeof LlmRequestSchema>;

export const LlmResultSchema = z.object({
  output: z.unknown(),
  text: z.string().optional(),
  session: z.string().optional(),
  usage: z.record(z.string(), z.unknown()).optional(),
  costEstimateUsd: z.number().optional(),
  /** Vendor-neutral token counts for the run (spec 18 §4.6); absent when the backend reports none. */
  tokens: z
    .object({
      input: z.number().int().nonnegative(),
      output: z.number().int().nonnegative(),
      cacheRead: z.number().int().nonnegative(),
      cacheWrite: z.number().int().nonnegative(),
    })
    .optional(),
  /** How long the backend keeps its prompt cache warm, in ms; absent when unknown. */
  cacheLifetimeMs: z.number().optional(),
  backendVersion: z.string(),
  model: z.string().optional(),
});
export type LlmResult = z.infer<typeof LlmResultSchema>;

/** 08 §1 detection sources. */
export const DETECT_SOURCES = ["override", "login-shell", "where", "known-path"] as const;
export const DetectSourceSchema = z.enum(DETECT_SOURCES);
export type DetectSource = z.infer<typeof DetectSourceSchema>;

/** Result of `LlmBackend.detect()` (08 §1): installed / not_installed / outdated. */
export const BackendStatusSchema = z.object({
  backend: z.string(),
  status: z.enum(["installed", "not_installed", "outdated"]),
  version: z.string().nullable(),
  path: z.string().nullable(),
  source: DetectSourceSchema.nullable(),
  /** Required flags absent from `claude --help` (capability probe, 08 §1). */
  missingFlags: z.array(z.string()).default([]),
  elapsedMs: z.number(),
  /** `llm.claude-cli.path` was set but unusable (not absolute / not a file) and was ignored. */
  overrideIgnored: z.boolean().default(false),
  /** Spawn failure cause (e.g. `EACCES: ...`) when the binary was found but could not be run. */
  hint: z.string().optional(),
  /** Set when `status` is `outdated` (a generic `llm_incompatible`) or a check/test failed. */
  error: KineErrorSchema.optional(),
  /** `checkAuth()` / `test()` result (08 §1 interface: signed_in | signed_out | limited | not_required). */
  auth: z.enum(LLM_AUTH_STATES).optional(),
  /** The CLI's `auth status` `authMethod` (08 §2). */
  authMethod: z.enum(LLM_AUTH_METHODS).nullable().optional(),
  /** CLI-reported login expiry as printed (08 §2 stores it; format UNVERIFIED: ISO string or epoch ms). */
  loginExpiresAt: z.union([z.string(), z.number()]).nullable().optional(),
  /** Usage-limit reset (epoch ms) when `auth` is `limited`. */
  resetAt: z.number().nullable().optional(),
});
export type BackendStatus = z.infer<typeof BackendStatusSchema>;
