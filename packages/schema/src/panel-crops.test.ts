import { describe, expect, it } from "vitest";
import { PanelCropsSchema } from "./panel-crops";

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
