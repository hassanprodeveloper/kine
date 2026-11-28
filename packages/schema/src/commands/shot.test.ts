import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";

const ULID = "01JABCDEFGHJKMNPQRSTVWXYZ0";
const ULID2 = "01JABCDEFGHJKMNPQRSTVWXYZ1";

describe("shot.setLook / shot.preflight (Q-2-49)", () => {
  it("shot.setLook takes a look id or null", () => {
    const c = commandSchemas["shot.setLook"]!;
    expect(c.payload.safeParse({ shotId: ULID, subjectId: ULID2, lookId: ULID2 }).success).toBe(true);
    expect(c.payload.safeParse({ shotId: ULID, subjectId: ULID2, lookId: null }).success).toBe(true);
    expect(c.payload.safeParse({ shotId: ULID, subjectId: ULID2 }).success).toBe(false);
  });
  it("shot.preflight returns issues", () => {
    const c = commandSchemas["shot.preflight"]!;
    expect(c.payload.safeParse({ shotId: ULID }).success).toBe(true);
    expect(c.result.safeParse({ issues: [{ ruleId: "PF-REFS", severity: "block", message: "m" }] }).success).toBe(true);
    expect(c.result.safeParse({ issues: [{ ruleId: "x", severity: "bad", message: "m" }] }).success).toBe(false);
  });
  it("keeps the slice-1 shot commands", () => {
    expect(commandSchemas["shot.create"]).toBeDefined();
    expect(commandSchemas["shot.update"]).toBeDefined();
  });
});
