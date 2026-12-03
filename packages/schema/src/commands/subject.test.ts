import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";

const ULID = "01JABCDEFGHJKMNPQRSTVWXYZ0";
const ULID2 = "01JABCDEFGHJKMNPQRSTVWXYZ1";
const payload = (t: string, v: unknown) => commandSchemas[t]!.payload.safeParse(v);

describe("subject / look commands (03 §3, Q-2-26, Q-2-64)", () => {
  it("subject.create: kind + name, optional text fields restricted to the known keys", () => {
    expect(payload("subject.create", { kind: "character", name: "Ali" }).success).toBe(true);
    expect(payload("subject.create", { kind: "prop", name: "Lamp", fields: { role: "light", ageRange: null } }).success).toBe(true);
    expect(payload("subject.create", { kind: "vehicle", name: "x" }).success).toBe(false);
    expect(payload("subject.create", { kind: "prop", name: "  " }).success).toBe(false);
    expect(payload("subject.create", { kind: "prop", name: "x", fields: { mood: "y" } }).success).toBe(false);
  });
  it("subject.update / delete name the subject", () => {
    expect(payload("subject.update", { subjectId: ULID, name: "B", fields: { look: "red coat" } }).success).toBe(true);
    expect(payload("subject.update", { name: "B" }).success).toBe(false);
    expect(payload("subject.delete", { subjectId: ULID }).success).toBe(true);
    expect(payload("subject.delete", { subjectId: "nope" }).success).toBe(false);
  });
  it("look.create / look.update (panelCrops optional)", () => {
    expect(payload("look.create", { subjectId: ULID, name: "suit", description: "navy" }).success).toBe(true);
    const crops = { front: { x: 0, y: 0, w: 0.3, h: 1 }, back: { x: 0.3, y: 0, w: 0.3, h: 1 }, headshot: { x: 0.6, y: 0, w: 0.4, h: 1 } };
    expect(payload("look.update", { lookId: ULID, panelCrops: crops }).success).toBe(true);
    expect(payload("look.update", { lookId: ULID, description: "x" }).success).toBe(true);
    expect(payload("look.update", { lookId: ULID, panelCrops: { front: 1 } }).success).toBe(false);
  });
  it("look.delete takes a look id", () => {
    expect(payload("look.delete", { lookId: ULID }).success).toBe(true);
    expect(payload("look.delete", { lookId: "nope" }).success).toBe(false);
    expect(payload("look.delete", { lookId: ULID, force: true }).success).toBe(false);
  });
  it("look.lock is the Q-2-26 union", () => {
    expect(payload("look.lock", { action: "lock", lookId: ULID, takeId: ULID2 }).success).toBe(true);
    expect(payload("look.lock", { action: "lock", lookId: ULID, takeId: ULID2, registerIdentity: true }).success).toBe(true);
    expect(payload("look.lock", { action: "unlock", lookId: ULID }).success).toBe(true);
    expect(payload("look.lock", { action: "lock", lookId: ULID }).success).toBe(false);
    expect(payload("look.lock", { action: "unlock", lookId: ULID, takeId: ULID2 }).success).toBe(false);
  });
  it("look.registerIdentity and look.rerender", () => {
    expect(payload("look.registerIdentity", { lookId: ULID }).success).toBe(true);
    expect(payload("look.rerender", { lookId: ULID }).success).toBe(true);
    expect(commandSchemas["look.rerender"]!.result.safeParse({ lookId: ULID, cardId: ULID2, takeIds: [ULID] }).success).toBe(true);
    expect(commandSchemas["look.rerender"]!.result.safeParse({ lookId: ULID }).success).toBe(false);
  });
  it("results", () => {
    expect(commandSchemas["subject.create"]!.result.safeParse({ subjectId: ULID, nodeId: ULID, lookId: ULID2, cardId: ULID2 }).success).toBe(true);
    expect(commandSchemas["look.update"]!.result.safeParse({ lookId: ULID, derived: false }).success).toBe(true);
  });
});
