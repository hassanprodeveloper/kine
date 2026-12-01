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
  it("sheet.generate (S4-T03) also takes a new variant; sheet.writePrompt", () => {
    const g = commandSchemas["sheet.generate"]!;
    expect(g.payload.safeParse({ subjectId: ULID, name: "Suit", prompt: "p" }).success).toBe(true);
    expect(g.payload.safeParse({ subjectId: ULID, name: "Suit" }).success).toBe(false);
    const w = commandSchemas["sheet.writePrompt"]!;
    expect(w.payload.safeParse({ subjectId: ULID, name: "Suit", referenceAssetIds: [ULID], skillIds: ["a"] }).success).toBe(true);
    expect(w.payload.safeParse({ name: "Suit" }).success).toBe(false);
    expect(w.result.safeParse({ prompt: "p" }).success).toBe(true);
  });
  it("sheet.upload names a new variant from a path", () => {
    const c = commandSchemas["sheet.upload"]!;
    expect(c.payload.safeParse({ subjectId: ULID, name: "Suit", path: "/a/b.png" }).success).toBe(true);
    expect(c.payload.safeParse({ subjectId: ULID, name: "  ", path: "/a/b.png" }).success).toBe(false);
    expect(c.payload.safeParse({ lookId: ULID }).success).toBe(false);
    expect(c.result.safeParse({ lookId: ULID, cardId: ULID, takeId: ULID2 }).success).toBe(true);
  });
  it("sheet.probeUpload takes an optional path", () => {
    const q = querySchemas["sheet.probeUpload"]!;
    expect(q.payload.safeParse({}).success).toBe(true);
    expect(q.payload.safeParse({ path: "/a.png" }).success).toBe(true);
    expect(q.result.safeParse({ path: null, width: null, height: null, ok: false }).success).toBe(true);
    expect(q.result.safeParse({ path: "/a.png", width: 2048, height: 1024, ok: true }).success).toBe(true);
  });
  it("sheet.promptPreview", () => {
    const q = querySchemas["sheet.promptPreview"]!;
    expect(q.payload.safeParse({ lookId: ULID }).success).toBe(true);
    expect(q.result.safeParse({ prompt: "p", modelId: "m" }).success).toBe(true);
    expect(q.result.safeParse({ prompt: "p" }).success).toBe(false);
  });
});
