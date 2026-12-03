import * as z from "zod";
import { UlidSchema } from "../ids";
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

declare module "./map" {
  interface CommandMap {
    "style.update": { payload: z.input<typeof StyleUpdatePayloadSchema>; result: z.output<typeof StyleUpdateResultSchema> };
    "scene.styleOverride": { payload: z.input<typeof SceneStyleOverridePayloadSchema>; result: z.output<typeof SceneStyleOverrideResultSchema> };
  }
}

defineCommandSchemas({
  "style.update": { payload: StyleUpdatePayloadSchema, result: StyleUpdateResultSchema },
  "scene.styleOverride": { payload: SceneStyleOverridePayloadSchema, result: SceneStyleOverrideResultSchema },
});
