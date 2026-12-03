import { describe, expect, it } from "vitest";
import { eventSchemas } from "./index";

const field = { value: "Ali", source: "script", missing: false };
const samples: Record<string, unknown> = {
  "subject.upserted": { kind: "character", name: "Ali", slug: "ali", fields: { role: field }, node_id: "n1" },
  "subject.removed": {},
  "look.upserted": {
    subject_id: "s1", name: "default", slug: "default", description: "", locked_sheet_asset_id: "a1", locked_at: 5,
    voice_ref_asset_id: null, derived_from_look_id: null, panel_crops: null,
  },
  "identity.updated": {
    look_id: "l1", provider: "byteplus", kind: "byteplus_asset", status: "active", external_id: "asset-1", external_group_id: "g1",
    source_asset_id: "a1", error: null, created_at: 1, updated_at: 2,
  },
};

describe("subject / look / identity events (Q-2-40)", () => {
  it.each(Object.entries(samples))("%s round-trips and is strict", (type, sample) => {
    expect(eventSchemas[type]!.parse(sample)).toEqual(sample);
    expect(eventSchemas[type]!.safeParse({ ...(sample as object), url: "https://x" }).success).toBe(false);
  });
  it("accepts patches (every field optional) and rejects bad enums", () => {
    expect(eventSchemas["look.upserted"]!.safeParse({ locked_at: 9 }).success).toBe(true);
    expect(eventSchemas["identity.updated"]!.safeParse({ status: "active" }).success).toBe(true);
    expect(eventSchemas["identity.updated"]!.safeParse({ status: "done" }).success).toBe(false);
    expect(eventSchemas["subject.upserted"]!.safeParse({ kind: "vehicle" }).success).toBe(false);
  });
});
