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
  /** DL-82: collapsed state of the project screen's Outline aside and right slot. */
  "ui.outlineCollapsed": z.boolean().optional(),
  "ui.rightPanelCollapsed": z.boolean().optional(),
  "ui.openTabs": z.array(z.string()).optional(),
  /** Model ids switched off in Providers (PV2); the array replaces the stored one whole. */
  "models.disabled": z.array(z.string()).optional(),
  "llm.concurrency": z.number().int().min(1).max(4).optional(),
  "updates.check": z.boolean().optional(),
  "updates.channel": z.enum(["latest", "beta"]).optional(),
});
export type SettingsPatch = z.output<typeof SettingsPatchSchema>;

export const SettingsUpdatePayloadSchema = z.strictObject({ patch: SettingsPatchSchema });
/** The whole settings object after the patch (settings hold no secrets). */
export const SettingsUpdateResultSchema = z.strictObject({ settings: AppSettingsSchema });

export const OnboardingCompletePayloadSchema = z.strictObject({});
export const OnboardingCompleteResultSchema = z.strictObject({ completedAt: z.number() });

/**
 * `app.pickDirectory` (Q-1-29, Q-1-31): the renderer cannot reach main, so the engine asks the host to open the native
 * folder dialog (host RPC `dialog.openDirectory`). `path` is null when the user cancels.
 */
export const AppPickDirectoryPayloadSchema = z.strictObject({});
export const AppPickDirectoryResultSchema = z.strictObject({ path: z.string().min(1).nullable() });

/**
 * `app.revealDataFolder` (DL-95 (6)): shows the app data folder (`paths.userData`) in the OS file manager through the
 * host RPC `shell.revealPath`. The renderer sends no path.
 */
export const AppRevealDataFolderPayloadSchema = z.strictObject({});
export const AppRevealDataFolderResultSchema = z.strictObject({});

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
    "app.pickDirectory": {
      payload: z.input<typeof AppPickDirectoryPayloadSchema>;
      result: z.output<typeof AppPickDirectoryResultSchema>;
    };
    "app.revealDataFolder": {
      payload: z.input<typeof AppRevealDataFolderPayloadSchema>;
      result: z.output<typeof AppRevealDataFolderResultSchema>;
    };
  }
}

defineCommandSchemas({
  "settings.update": { payload: SettingsUpdatePayloadSchema, result: SettingsUpdateResultSchema },
  "onboarding.complete": { payload: OnboardingCompletePayloadSchema, result: OnboardingCompleteResultSchema },
  "app.pickDirectory": { payload: AppPickDirectoryPayloadSchema, result: AppPickDirectoryResultSchema },
  "app.revealDataFolder": { payload: AppRevealDataFolderPayloadSchema, result: AppRevealDataFolderResultSchema },
});
