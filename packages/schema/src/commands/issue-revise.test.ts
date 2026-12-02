import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";
import { querySchemas } from "../queries/index";
import { IssueSchema, ISSUE_SOURCES, LIKELY_CAUSES, PinSchema } from "../issue";
import { TakeAnalyzeIssueOutputSchema } from "../llm/take-analyze-issue";
import { TakeReviseOutputSchema } from "../llm/take-revise";

const A = "01JABCDEFGHJKMNPQRSTVWXYZ0";
const B = "01JABCDEFGHJKMNPQRSTVWXYZ1";

describe("DL-99 issue and revise contracts", () => {
  it("lists causes and sources", () => {
    expect(LIKELY_CAUSES).toEqual(["prompt", "reference", "model_limit", "random"]);
    expect(ISSUE_SOURCES).toEqual(["user", "inspect", "review"]);
  });
  it("pin fields are all optional and strict", () => {
    expect(PinSchema.parse({})).toEqual({});
    expect(PinSchema.parse({ frameMs: 400, x: 0.2, y: 0.5 })).toEqual({ frameMs: 400, x: 0.2, y: 0.5 });
    expect(PinSchema.safeParse({ z: 1 }).success).toBe(false);
  });
  it("issue row parses", () => {
    const row = {
      id: A, takeId: B, cardKind: "shot", modelId: "m", subjectIds: [A], category: "composition", severity: "low",
      description: "d", fixInstruction: "f", likelyCause: "prompt", source: "user", note: "n", pin: null,
      resolvedByTakeId: null, lessonId: null, createdAt: 1,
    };
    expect(IssueSchema.parse(row)).toEqual(row);
    expect(IssueSchema.safeParse({ ...row, likelyCause: "x" }).success).toBe(false);
  });
  it("take.reportIssue", () => {
    const s = commandSchemas["take.reportIssue"]!;
    expect(s.payload.parse({ takeId: A, note: "cup missing", pin: { frameMs: 1 } })).toBeTruthy();
    expect(s.payload.safeParse({ takeId: A }).success).toBe(false);
    expect(s.result.parse({ issueId: B })).toEqual({ issueId: B });
  });
  it("take.analyzeIssue", () => {
    const s = commandSchemas["take.analyzeIssue"]!;
    expect(s.payload.parse({ issueId: A })).toEqual({ issueId: A });
    expect(s.result.parse({ issueIds: [A], summary: "s" })).toEqual({ issueIds: [A], summary: "s" });
  });
  it("take.revise", () => {
    const s = commandSchemas["take.revise"]!;
    expect(s.payload.parse({ fromTakeId: A, issueIds: [B], withLessons: true })).toBeTruthy();
    expect(s.payload.safeParse({ fromTakeId: A, issueIds: [], withLessons: true }).success).toBe(false);
    expect(s.payload.safeParse({ fromTakeId: A, issueIds: [B] }).success).toBe(false);
    expect(s.payload.safeParse({ fromTakeId: A, issueIds: [B], withLessons: true, issueEdits: [{ issueId: B, note: "x" }] }).success).toBe(true);
    expect(s.payload.safeParse({ fromTakeId: A, issueIds: [B], withLessons: true, issueEdits: [{ issueId: A, note: "x" }] }).success).toBe(false);
    expect(s.payload.safeParse({ fromTakeId: A, issueIds: [B], withLessons: true, issueEdits: [{ issueId: B, note: "" }] }).success).toBe(false);
    expect(s.payload.safeParse({ fromTakeId: A, issueIds: [B], withLessons: true, issueEdits: [{ issueId: B, note: "x".repeat(501) }] }).success).toBe(false);
    expect(s.result.parse({ takeId: A })).toEqual({ takeId: A });
  });
  it("take.select", () => {
    const s = commandSchemas["take.select"]!;
    expect(s.payload.parse({ takeId: A })).toEqual({ takeId: A });
    expect(s.result.parse({ cardId: A, takeId: B })).toEqual({ cardId: A, takeId: B });
  });
  it("queries", () => {
    expect(querySchemas["take.issues"]!.payload.parse({ takeId: A })).toEqual({ takeId: A });
    expect(querySchemas["take.issues"]!.result.parse({ issues: [] })).toEqual({ issues: [] });
    const e = querySchemas["take.reviseEstimate"]!;
    expect(e.payload.parse({ fromTakeId: A })).toEqual({ fromTakeId: A });
    expect(e.result.parse({ credits: 5, modelId: "m" })).toEqual({ credits: 5, modelId: "m" });
    expect(e.result.parse({ credits: 5, usd: 0.1, modelId: "m" })).toMatchObject({ usd: 0.1 });
  });
  it("step outputs", () => {
    const issue = { category: "composition", severity: "high", description: "d", fixInstruction: "f", likelyCause: "random" };
    expect(TakeAnalyzeIssueOutputSchema.parse({ issues: [issue], summary: "s" })).toBeTruthy();
    expect(TakeAnalyzeIssueOutputSchema.safeParse({ issues: [{ ...issue, category: "x" }], summary: "s" }).success).toBe(false);
    expect(TakeReviseOutputSchema.parse({ prompt: "p", changeNote: "c" })).toBeTruthy();
    expect(TakeReviseOutputSchema.parse({ spec: { a: 1 }, changeNote: "c" })).toBeTruthy();
    expect(TakeReviseOutputSchema.safeParse({ changeNote: "c" }).success).toBe(false);
  });
});
