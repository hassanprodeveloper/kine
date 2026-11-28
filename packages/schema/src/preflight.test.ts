import { describe, expect, it } from "vitest";
import { PreflightIssueSchema } from "./preflight";

describe("PreflightIssueSchema (Q-2-49)", () => {
  it("round-trips block and warn issues, with and without `set`", () => {
    const a = { ruleId: "PF-REFS", severity: "block", message: "too many refs" };
    const b = { ruleId: "PF-ID-1", severity: "warn", message: "no Seedance identity", set: { duration: 5 } };
    expect(PreflightIssueSchema.parse(a)).toEqual(a);
    expect(PreflightIssueSchema.parse(b)).toEqual(b);
  });
  it("rejects unknown severities and unknown keys", () => {
    expect(PreflightIssueSchema.safeParse({ ruleId: "x", severity: "info", message: "m" }).success).toBe(false);
    expect(PreflightIssueSchema.safeParse({ ruleId: "x", severity: "warn", message: "m", extra: 1 }).success).toBe(false);
  });
});
