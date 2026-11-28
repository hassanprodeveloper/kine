import * as z from "zod";
import { AppSettingsSchema } from "../settings";
import { defineCommandSchemas } from "./map";

/**
 * `settings.update {patch}` (03 §3, Q-1-31): a deep-partial of the user-settable `AppSettings` keys.
 * Hand-built (not `.partial()`): zod applies a key's default inside `.partial()`, which would silently reset
 * fields the patch does not mention. Engine-owned keys (`llm.status`, `tracker.latencyEwma`,
 * `onboarding.completedAt`) are not patchable; they change through their own commands/services.
 */
export const SettingsPatchSchema = z.strictObject({
  "llm.default": z.literal("claude-cli").optional(),
  "llm.claude-cli": z
    .strictObject({
      path: z.string().optional(),
      model: z.string().optional(),
      effort: z.string().optional(),
      inheritUserConfig: z.boolean().optional(),
      configDir: z.string().optional(),
    })
    .optional(),
  projectsRoot: z.string().nullable().optional(),
  defaults: z
    .strictObject({
      imageModel: z.string().nullable().optional(),
      videoModel: z.string().nullable().optional(),
      aspect: z.string().nullable().optional(),
      resolution: z.string().nullable().optional(),
      duration: z.number().nullable().optional(),
      draft: z.boolean().optional(),
    })
    .optional(),
  "dev.flags": z.record(z.string(), z.boolean()).optional(),
});
export type SettingsPatch = z.output<typeof SettingsPatchSchema>;

export const SettingsUpdatePayloadSchema = z.strictObject({ patch: SettingsPatchSchema });
/** The whole settings object after the patch (settings hold no secrets). */
export const SettingsUpdateResultSchema = z.strictObject({ settings: AppSettingsSchema });

export const OnboardingCompletePayloadSchema = z.strictObject({});
export const OnboardingCompleteResultSchema = z.strictObject({ completedAt: z.number() });

declare module "./map" {
  interface CommandMap {
    "settings.update": {
      payload: z.input<typeof SettingsUpdatePayloadSchema>;
      result: z.output<typeof SettingsUpdateResultSchema>;
    };
    "onboarding.complete": {
      payload: z.input<typeof OnboardingCompletePayloadSchema>;
      result: z.output<typeof OnboardingCompleteResultSchema>;
    };
  }
}

defineCommandSchemas({
  "settings.update": { payload: SettingsUpdatePayloadSchema, result: SettingsUpdateResultSchema },
  "onboarding.complete": { payload: OnboardingCompletePayloadSchema, result: OnboardingCompleteResultSchema },
});
