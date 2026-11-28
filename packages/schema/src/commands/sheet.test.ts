import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";
import { querySchemas } from "../queries";

const ULID = "01JABCDEFGHJKMNPQRSTVWXYZ0";
const ULID2 = "01JABCDEFGHJKMNPQRSTVWXYZ1";

describe("sheet commands and query (03 §3-4, Q-2-22)", () => {
  it("sheet.generate", () => {
    const c = commandSchemas["sheet.generate"]!;
    expect(c.payload.safeParse({ lookId: ULID }).success).toBe(true);
    expect(c.payload.safeParse({ lookId: ULID, prompt: "p", modelId: "m" }).success).toBe(true);
    expect(c.payload.safeParse({ prompt: "p" }).success).toBe(false);
    expect(c.result.safeParse({ cardId: ULID, takeIds: [ULID2] }).success).toBe(true);
  });
  it("sheet.upload returns a take or {cancelled:true}", () => {
    const c = commandSchemas["sheet.upload"]!;
    expect(c.payload.safeParse({ lookId: ULID }).success).toBe(true);
    expect(c.result.safeParse({ cardId: ULID, takeId: ULID2 }).success).toBe(true);
    expect(c.result.safeParse({ cancelled: true }).success).toBe(true);
    expect(c.result.safeParse({ cancelled: false }).success).toBe(false);
  });
  it("sheet.promptPreview", () => {
    const q = querySchemas["sheet.promptPreview"]!;
    expect(q.payload.safeParse({ lookId: ULID }).success).toBe(true);
    expect(q.result.safeParse({ prompt: "p", modelId: "m" }).success).toBe(true);
    expect(q.result.safeParse({ prompt: "p" }).success).toBe(false);
  });
});
