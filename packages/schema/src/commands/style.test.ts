import { describe, expect, it } from "vitest";
import { commandSchemas } from "../index";
import { SceneStyleOverridePayloadSchema, StyleBlockSchema, StyleUpdatePayloadSchema } from "./style";

const SCENE = "01HZX0000000000000000000AA";

describe("style commands (03 §3)", () => {
  it("registers both commands with payload and result schemas", () => {
    for (const t of ["style.update", "scene.styleOverride"]) expect(commandSchemas[t]).toBeDefined();
  });

  it("style block keys are exactly lens, lighting, palette, filmLook, freeText (02 §3)", () => {
    expect(Object.keys(StyleBlockSchema.shape)).toEqual(["lens", "lighting", "palette", "filmLook", "freeText"]);
    expect(StyleBlockSchema.safeParse({ lens: "35mm", other: "x" }).success).toBe(false);
  });

  it("style.update takes a style block", () => {
    expect(StyleUpdatePayloadSchema.safeParse({ style: { lens: "35mm", palette: null } }).success).toBe(true);
    expect(StyleUpdatePayloadSchema.safeParse({}).success).toBe(false);
  });

  it("scene.styleOverride takes a block or null to clear", () => {
    expect(SceneStyleOverridePayloadSchema.safeParse({ sceneId: SCENE, style: null }).success).toBe(true);
    expect(SceneStyleOverridePayloadSchema.safeParse({ sceneId: SCENE, style: { lighting: "dusk" } }).success).toBe(true);
    expect(SceneStyleOverridePayloadSchema.safeParse({ sceneId: SCENE }).success).toBe(false);
  });
});
