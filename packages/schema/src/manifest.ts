// Model manifest contract (05 §4.1 ModelManifest, §4.2 ParamSpec, §4.3 Cond/Rule; DL-07, DL-36).
import * as z from 'zod';

export type Cond =
  | { param: string; eq?: unknown; in?: unknown[]; gt?: number; lt?: number }
  | { mode: 'first_frame' | 'first_last' | 'references' | 'elements' }
  | { refs: 'images' | 'videos' | 'audios'; gt?: number; eq?: number }
  | { all: Cond[] }
  | { any: Cond[] }
  | { not: Cond };

export const CondSchema: z.ZodType<Cond> = z.lazy(() =>
  z.union([
    z.strictObject({
      param: z.string(),
      eq: z.unknown().optional(),
      in: z.array(z.unknown()).optional(),
      gt: z.number().optional(),
      lt: z.number().optional(),
    }),
    z.strictObject({
      mode: z.enum(['first_frame', 'first_last', 'references', 'elements']),
    }),
    z.strictObject({
      refs: z.enum(['images', 'videos', 'audios']),
      gt: z.number().optional(),
      eq: z.number().optional(),
    }),
    z.strictObject({ all: z.array(CondSchema) }),
    z.strictObject({ any: z.array(CondSchema) }),
    z.strictObject({ not: CondSchema }),
  ]),
) as z.ZodType<Cond>;

export const RuleSchema = z
  .strictObject({
    id: z.string(),
    if: CondSchema,
    require: CondSchema.optional(),
    forbid: CondSchema.optional(),
    set: z.record(z.string(), z.unknown()).optional(),
    severity: z.enum(['block', 'warn']),
    message: z.string(),
  })
  .refine((r) => [r.require, r.forbid, r.set].filter((x) => x !== undefined).length === 1, {
    message: 'a rule must have exactly one of require, forbid, set',
  });
export type Rule = z.infer<typeof RuleSchema>;

export const ParamSpecSchema = z.strictObject({
  key: z.string(),
  type: z.enum(['enum', 'int', 'number', 'bool', 'string']),
  label: z.string(),
  help: z.string().optional(),
  default: z.unknown(),
  options: z
    .array(
      z.strictObject({
        value: z.union([z.string(), z.number()]),
        label: z.string(),
      }),
    )
    .optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
  providerField: z.string(),
  showWhen: CondSchema.optional(),
  group: z.enum(['basic', 'advanced']).optional(),
  projectDefaultKey: z.string().optional(),
  fixed: z.boolean().optional(), // always sent as `default`, never shown or editable (05 §4.2)
  hidden: z.boolean().optional(), // set by the engine, never shown (05 §4.2)
});
export type ParamSpec = z.infer<typeof ParamSpecSchema>;

export const MANIFEST_PROVIDERS = ['byteplus', 'kling', 'minimax', 'openai', 'google'] as const;

export const ModelManifestSchema = z.strictObject({
  id: z.string(),
  provider: z.enum(MANIFEST_PROVIDERS),
  providerModelId: z.string(),
  endpoint: z.string(),
  displayName: z.string(),
  family: z.string(),
  modality: z.enum(['image', 'video']),
  status: z.enum(['ga', 'preview', 'deprecated']),
  shutdownDate: z.string().nullable(),
  successor: z.string().nullable(),
  capabilities: z.strictObject({
    durations: z
      .strictObject({
        min: z.number(),
        max: z.number(),
        step: z.number().optional(),
        allowed: z.array(z.number()).optional(),
        auto: z.boolean(),
      })
      .nullable(),
    resolutions: z.array(z.string()),
    aspectRatios: z.array(z.string()),
    sizes: z.array(z.string()).optional(),
    refs: z.strictObject({
      images: z.number(),
      videos: z.number(),
      audios: z.number(),
      audio: z
        .strictObject({
          minSec: z.number(),
          maxSec: z.number(),
          totalMaxSec: z.number(),
          maxBytes: z.number(),
          formats: z.array(z.string()),
        })
        .optional(),
      // Per-file limits enforced by the adapter's validate() (Q-1-65); the rules DSL checks counts only.
      video: z
        .strictObject({
          minSec: z.number(),
          maxSec: z.number(),
          totalMaxSec: z.number(),
          maxBytes: z.number(),
        })
        .optional(),
      image: z
        .strictObject({
          minRatio: z.number(),
          maxRatio: z.number(),
          minSidePx: z.number(),
          maxSidePx: z.number(),
        })
        .optional(),
      elements: z.number(),
      total: z.number().nullable(),
      imageMaxBytes: z.number(),
      requestMaxBytes: z.number().nullable(),
      videoTransport: z.enum(['url_or_asset', 'data_uri', 'none']),
      imageTransport: z.enum(['data_uri', 'url', 'multipart', 'inline']),
    }),
    frames: z.strictObject({
      first: z.boolean(),
      last: z.boolean(),
      lastOnly: z.boolean(),
    }),
    mutuallyExclusiveModes: z.array(
      z.array(z.enum(['first_frame', 'first_last', 'references', 'elements'])),
    ),
    nativeAudio: z.enum(['always', 'optional', 'none']),
    draft: z.strictObject({
      kind: z.enum(['native', 'none']),
      draftResolution: z.string().optional(),
      finalResolutions: z.array(z.string()).optional(),
      ttlDays: z.number().optional(),
    }),
    seed: z.strictObject({ supported: z.boolean() }),
    negativePrompt: z.enum(['field', 'inline', 'none']),
    prompt: z.strictObject({
      maxChars: z.number(),
      recommendedChars: z.number().optional(),
      refSyntax: z.enum(['image_n_text', 'bracket_image_n', 'at_name', 'none']),
    }),
    identity: z.strictObject({
      kind: z.enum(['byteplus_asset', 'kling_element', 'none']),
    }),
    variants: z.strictObject({ max: z.number() }),
    lastFrameOutput: z.boolean(),
  }),
  limits: z.strictObject({
    rpm: z.number().nullable(),
    concurrencyDefault: z.number(),
    concurrencyMax: z.number().nullable(),
    dependsOnAccount: z.boolean(),
    byResolution: z
      .record(z.string(), z.strictObject({ rpm: z.number().nullable(), concurrency: z.number() }))
      .optional(),
  }),
  latency: z.strictObject({
    baseSec: z.number(),
    perOutputSec: z.number(),
    byResolution: z.record(z.string(), z.number()),
  }),
  params: z.array(ParamSpecSchema),
  rules: z.array(RuleSchema),
  customForm: z.enum(['seedance-omni-refs', 'kling-elements']).nullable(),
  sources: z.array(z.url()),
  unverified: z.array(z.string()),
});
export type ModelManifest = z.infer<typeof ModelManifestSchema>;
