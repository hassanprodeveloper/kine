import { describe, expect, it } from "vitest";
import { clampPanelCrops, defaultPanelCrops, MIN_CROP_SIZE, PanelCropsSchema } from "./panel-crops";

const box = (x: number, w: number) => ({ x, y: 0, w, h: 1 });
const ok = { front: box(0, 0.33), back: box(0.33, 0.33), headshot: box(0.66, 0.34) };

describe("PanelCropsSchema (Q-2-29)", () => {
  it("accepts front/back/headshot boxes as fractions of the sheet", () => {
    expect(PanelCropsSchema.parse(ok)).toEqual(ok);
  });
  it("rejects a missing panel, an unknown key and out-of-range values", () => {
    expect(PanelCropsSchema.safeParse({ front: ok.front, back: ok.back }).success).toBe(false);
    expect(PanelCropsSchema.safeParse({ ...ok, extra: ok.front }).success).toBe(false);
    expect(PanelCropsSchema.safeParse({ ...ok, front: box(-0.1, 0.3) }).success).toBe(false);
    expect(PanelCropsSchema.safeParse({ ...ok, front: box(0.5, 0.6) }).success).toBe(false);
    expect(PanelCropsSchema.safeParse({ ...ok, front: { x: 0, y: 0, w: 0, h: 1 } }).success).toBe(false);
  });
});

describe("defaultPanelCrops (Q-2-29)", () => {
  it("is exact thirds left to right: front, back, headshot, full height", () => {
    const d = defaultPanelCrops();
    expect(d).toEqual({
      front: { x: 0, y: 0, w: 1 / 3, h: 1 },
      back: { x: 1 / 3, y: 0, w: 1 / 3, h: 1 },
      headshot: { x: 2 / 3, y: 0, w: 1 / 3, h: 1 },
    });
    expect(PanelCropsSchema.safeParse(d).success).toBe(true);
  });
  it("returns a fresh object each call", () => {
    expect(defaultPanelCrops()).not.toBe(defaultPanelCrops());
  });
});

describe("clampPanelCrops (Q-2-69)", () => {
  it("keeps an in-bounds value unchanged", () => {
    const d = defaultPanelCrops();
    expect(clampPanelCrops(d)).toEqual(d);
  });
  it("pulls boxes back inside the sheet and always satisfies the schema", () => {
    const wild = {
      front: { x: -0.5, y: 0.9, w: 0.4, h: 0.5 },
      back: { x: 0.8, y: -1, w: 2, h: 0 },
      headshot: { x: 0.2, y: 0.2, w: -1, h: Number.POSITIVE_INFINITY },
    };
    const out = clampPanelCrops(wild);
    expect(PanelCropsSchema.safeParse(out).success).toBe(true);
    expect(out.front).toEqual({ x: 0, y: 0.5, w: 0.4, h: 0.5 });
    expect(out.back.w).toBe(1);
    expect(out.back.h).toBe(MIN_CROP_SIZE);
    expect(out.headshot).toEqual(defaultPanelCrops().headshot); // a non-finite value resets that box
    expect(clampPanelCrops({ ...wild, headshot: { x: 0.2, y: 0.2, w: -1, h: 0.3 } }).headshot.w).toBe(MIN_CROP_SIZE);
  });
});
