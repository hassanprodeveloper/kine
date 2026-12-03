// sheet.inspect step (S19-T05, DL-98 (2)): discovered, film scope, vision, 4 turns, medium effort; the recorded output is valid.
import { describe, expect, it } from "vitest";
import { SheetInspectOutputSchema } from "@kine/schema";
import { discoverSteps } from "./registry";
import { step } from "./sheet-inspect";
import recorded from "./__fixtures__/sheet-inspect.json";

describe("sheet.inspect step", () => {
  it("is discovered with the DL-98 settings and attaches the sheet", () => {
    expect(discoverSteps().get("sheet.inspect")).toBe(step);
    expect(step).toMatchObject({
      scope: "film",
      requires: { vision: true },
      maxTurns: 4,
      effort: "medium",
    });
    const ctx = step.buildContext(
      {
        nodeId: "n",
        kind: "character",
        subjectName: "Ali",
        lookName: "Suit",
        description: "in a suit",
        sheet: { relPath: "sheets/a.png", mime: "image/png" },
      },
      { projectRoot: "/x" },
    ) as { user: string; attachments: { relPath: string }[] };
    expect(ctx.attachments.map((a) => a.relPath)).toEqual(["sheets/a.png"]);
    expect(ctx.user).toContain("Look description: in a suit");
  });
  it("the recorded output matches the closed schema", () => {
    expect(SheetInspectOutputSchema.safeParse(recorded).success).toBe(true);
    expect(
      SheetInspectOutputSchema.safeParse({ ...recorded, extra: 1 }).success,
    ).toBe(false);
  });
});
