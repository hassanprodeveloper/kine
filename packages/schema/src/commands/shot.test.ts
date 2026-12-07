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

describe("shot.update modelId/settings, shot.updateMany (DL-93)", () => {
  const u = commandSchemas["shot.update"]!;
  it("modelId parses as string, null or absent; empty fails", () => {
    expect(u.payload.safeParse({ shotId: ULID, modelId: "m" }).success).toBe(true);
    expect(u.payload.safeParse({ shotId: ULID, modelId: null }).success).toBe(true);
    expect(u.payload.safeParse({ shotId: ULID }).success).toBe(true);
    expect(u.payload.safeParse({ shotId: ULID, modelId: "" }).success).toBe(false);
  });
  it("clearOverride is only the literal true", () => {
    expect(u.payload.safeParse({ shotId: ULID, clearOverride: true }).success).toBe(true);
    expect(u.payload.safeParse({ shotId: ULID, clearOverride: false }).success).toBe(false);
  });
  it("settings accepts an object and the payload stays strict", () => {
    expect(u.payload.safeParse({ shotId: ULID, settings: { resolution: "1080p" } }).success).toBe(true);
    expect(u.payload.safeParse({ shotId: ULID, settings: "x" }).success).toBe(false);
    expect(u.payload.safeParse({ shotId: ULID, nope: 1 }).success).toBe(false);
  });
  it("shot.updateMany round-trips", () => {
    const c = commandSchemas["shot.updateMany"]!;
    expect(c.payload.safeParse({ sceneId: ULID, modelId: "m" }).success).toBe(true);
    expect(c.payload.safeParse({ sceneId: ULID, modelId: "" }).success).toBe(false);
    expect(c.payload.safeParse({ sceneId: ULID, modelId: "m", x: 1 }).success).toBe(false);
    expect(c.result.safeParse({ shotIds: [ULID, ULID2] }).success).toBe(true);
    expect(c.result.safeParse({ shotIds: ["bad"] }).success).toBe(false);
  });
});

describe("shot.setCuts (DL-113)", () => {
  const c = commandSchemas["shot.setCuts"]!;
  const cut = { ord: 1, startSec: 0, endSec: 3, framing: null, angle: null, move: null, action: "A", dialogue: null, refs: [] };
  it("takes a shot id and at least one cut, and answers the duration", () => {
    expect(c.payload.safeParse({ shotId: ULID, cuts: [cut] }).success).toBe(true);
    expect(c.payload.safeParse({ shotId: ULID, cuts: [] }).success).toBe(false);
    expect(c.payload.safeParse({ shotId: ULID, cuts: [{ ...cut, endSec: 0 }] }).success).toBe(false);
    expect(c.result.safeParse({ shotId: ULID, durationSec: 5 }).success).toBe(true);
  });
});

describe("shot.delete / shot.reorder (V17-T07)", () => {
  const id = "01HZX0000000000000000000AA";
  it("takes {id} and {id, after|null}, strictly", () => {
    expect(commandSchemas["shot.delete"].payload.safeParse({ id }).success).toBe(true);
    expect(commandSchemas["shot.delete"].payload.safeParse({ id, x: 1 }).success).toBe(false);
    expect(commandSchemas["shot.reorder"].payload.safeParse({ id, after: null }).success).toBe(true);
    expect(commandSchemas["shot.reorder"].payload.safeParse({ id }).success).toBe(false);
  });
});
