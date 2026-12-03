// take.analyzeIssue step (S20-T04, DL-99 (2)): discovered, film scope, vision; attaches the output; the recorded output is valid.
import { describe, expect, it } from "vitest";
import { TakeAnalyzeIssueOutputSchema } from "@kine/schema";
import { discoverSteps } from "./registry";
import { step } from "./take-analyze-issue";
import recorded from "./__fixtures__/take-analyze-issue.json";

describe("take.analyzeIssue step", () => {
  it("is discovered with film scope and vision, and attaches the images; sheets and request are context", () => {
    expect(discoverSteps().get("take.analyzeIssue")).toBe(step);
    expect(step).toMatchObject({ scope: "film", requires: { vision: true } });
    const ctx = step.buildContext(
      {
        nodeId: "n",
        cardKind: "shot_video",
        note: "six fingers",
        pin: { frameMs: 400 },
        requestJson: '{"prompt":"a fox"}',
        attachments: [{ relPath: "f/01.jpg", mime: "image/jpeg", purpose: "frame 1" }],
        sheets: [{ subject: "Ali", relPath: "sheets/a.png" }],
      },
      { projectRoot: "/x" },
    ) as { user: string; attachments: { relPath: string }[] };
    expect(ctx.attachments.map((a) => a.relPath)).toEqual(["f/01.jpg"]);
    expect(ctx.user).toContain('{"prompt":"a fox"}');
    expect(ctx.user).toContain("- Ali: sheets/a.png");
  });
  it("the recorded output matches the closed schema", () => {
    expect(TakeAnalyzeIssueOutputSchema.safeParse(recorded).success).toBe(true);
    expect(TakeAnalyzeIssueOutputSchema.safeParse({ ...recorded, extra: 1 }).success).toBe(false);
  });
});
