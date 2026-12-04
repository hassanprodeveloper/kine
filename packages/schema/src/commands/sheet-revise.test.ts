import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";
import { ISSUE_CATEGORIES } from "../issue";
import { SheetInspectOutputSchema } from "../llm/sheet-inspect";

const A = "01JABCDEFGHJKMNPQRSTVWXYZ0";
const B = "01JABCDEFGHJKMNPQRSTVWXYZ1";

describe("DL-98 sheet revise / inspect / relock contracts", () => {
  it("sheet.writePrompt mode defaults to new; old payloads parse", () => {
    const w = commandSchemas["sheet.writePrompt"]!;
    expect((w.payload.parse({ lookId: A }) as { mode: string }).mode).toBe("new");
    expect(w.payload.safeParse({ lookId: A, mode: "revise", fromTakeId: B }).success).toBe(true);
    expect(w.payload.safeParse({ lookId: A, mode: "bogus" }).success).toBe(false);
  });
  it("sheet.revise", () => {
    const c = commandSchemas["sheet.revise"]!;
    expect(c.payload.safeParse({ lookId: A, fromTakeId: B, instruction: "fix hands", mode: "revise" }).success).toBe(true);
    expect(c.payload.safeParse({ lookId: A, fromTakeId: B, instruction: "x", mode: "extend", issueIds: [A], modelId: "m" }).success).toBe(true);
    expect(c.payload.safeParse({ lookId: A, fromTakeId: B, instruction: "x", mode: "new" }).success).toBe(false);
    expect(c.payload.safeParse({ lookId: A, instruction: "x", mode: "revise" }).success).toBe(true); // V4-T04: no fromTakeId = edit by prompt
    expect(c.result.safeParse({ takeId: B }).success).toBe(true);
  });
  it("sheet.inspect", () => {
    const c = commandSchemas["sheet.inspect"]!;
    expect(c.payload.safeParse({ lookId: A, takeId: B }).success).toBe(true);
    const out = { issues: [{ category: "anatomy_artifact", severity: "high", note: "six fingers", region: "left hand" }], suggestions: ["fix"] };
    expect(c.result.safeParse(out).success).toBe(true);
    expect(SheetInspectOutputSchema.safeParse({ issues: [{ category: "nope", severity: "low", note: "n" }], suggestions: [] }).success).toBe(false);
    expect(ISSUE_CATEGORIES).toHaveLength(12);
  });
  it("look.lock confirm and affectedShotIds are optional", () => {
    const l = commandSchemas["look.lock"]!;
    expect(l.payload.safeParse({ action: "lock", lookId: A, takeId: B }).success).toBe(true);
    expect(l.payload.safeParse({ action: "lock", lookId: A, takeId: B, confirm: true }).success).toBe(true);
    expect(l.result.safeParse({ lookId: A, locked: true }).success).toBe(true);
    expect(l.result.safeParse({ lookId: A, locked: true, affectedShotIds: [B] }).success).toBe(true);
  });
});
