import * as z from "zod";
import { UlidSchema } from "../ids";
import { LOOK_DERIVE_DESCRIPTION_MAX, LookDeriveOutputSchema } from "../look-derive";
import { STYLE_AXES, StylePolicySchema } from "../preferences";
import { defineCommandSchemas } from "./map";

// Style commands (03 §3 `style`; DL-15, 02 §3 `project.style_json` / `scene.style_override_json`).
// A block is the five fields of 02 §3; text is trimmed and blank fields are dropped by the handler.
const FieldText = z.string().nullable().optional();
export const StyleBlockSchema = z.strictObject({
  lens: FieldText,
  lighting: FieldText,
  palette: FieldText,
  filmLook: FieldText,
  freeText: FieldText,
});
export type StyleBlockInput = z.input<typeof StyleBlockSchema>;

/** `style.update {style}`: replaces the project style block. */
export const StyleUpdatePayloadSchema = z.strictObject({ style: StyleBlockSchema });
/** No node is created or touched (W1: no Style node), so there is nothing to return. */
export const StyleUpdateResultSchema = z.strictObject({});

/** `scene.styleOverride {sceneId, style | null}`: `null` clears the override (the scene uses the project style). */
export const SceneStyleOverridePayloadSchema = z.strictObject({ sceneId: UlidSchema, style: StyleBlockSchema.nullable() });
export const SceneStyleOverrideResultSchema = z.strictObject({ sceneId: UlidSchema });

/** `style.lock {imageAssetId, axes}` (DL-111): axes are trimmed, each 1–120 chars; no unlock (Q-V3-5). */
const AxisText = z.string().trim().min(1).max(120);
export const StyleLockPayloadSchema = z.strictObject({
  imageAssetId: z.string().min(1),
  axes: z.strictObject(Object.fromEntries(STYLE_AXES.map((k) => [k, AxisText])) as Record<(typeof STYLE_AXES)[number], typeof AxisText>),
});
export const StyleLockResultSchema = z.strictObject({ version: z.number().int().min(1), invalidatedCount: z.number().int().min(0) });

/** `style.setPolicy` (DL-104): merges the given flags; at least one is required. */
export const StyleSetPolicyPayloadSchema = z
  .strictObject({ inAssetImages: z.boolean().optional(), inVideoPrompts: z.boolean().optional() })
  .refine((v) => v.inAssetImages !== undefined || v.inVideoPrompts !== undefined, { message: "Give at least one style switch." });
export const StyleSetPolicyResultSchema = z.strictObject({ stylePolicy: StylePolicySchema });

/** `style.derive {description?, imageAssetId?}` (V3-T05): at least one; returns proposed axis texts, stores nothing. */
export const StyleDerivePayloadSchema = z
  .strictObject({ description: z.string().trim().max(LOOK_DERIVE_DESCRIPTION_MAX).optional(), imageAssetId: z.string().min(1).optional() })
  .refine((v) => (v.description !== undefined && v.description !== "") || v.imageAssetId !== undefined, { message: "Give a description or a reference image." });
export const StyleDeriveResultSchema = LookDeriveOutputSchema;

declare module "./map" {
  interface CommandMap {
    "style.update": { payload: z.input<typeof StyleUpdatePayloadSchema>; result: z.output<typeof StyleUpdateResultSchema> };
    "style.lock": { payload: z.input<typeof StyleLockPayloadSchema>; result: z.output<typeof StyleLockResultSchema> };
    "style.setPolicy": { payload: z.input<typeof StyleSetPolicyPayloadSchema>; result: z.output<typeof StyleSetPolicyResultSchema> };
    "style.derive": { payload: z.input<typeof StyleDerivePayloadSchema>; result: z.output<typeof StyleDeriveResultSchema> };
    "scene.styleOverride": { payload: z.input<typeof SceneStyleOverridePayloadSchema>; result: z.output<typeof SceneStyleOverrideResultSchema> };
  }
}

defineCommandSchemas({
  "style.update": { payload: StyleUpdatePayloadSchema, result: StyleUpdateResultSchema },
  "style.lock": { payload: StyleLockPayloadSchema, result: StyleLockResultSchema },
  "style.setPolicy": { payload: StyleSetPolicyPayloadSchema, result: StyleSetPolicyResultSchema },
  "style.derive": { payload: StyleDerivePayloadSchema, result: StyleDeriveResultSchema },
  "scene.styleOverride": { payload: SceneStyleOverridePayloadSchema, result: SceneStyleOverrideResultSchema },
});
