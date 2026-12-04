import { describe, expect, it } from "vitest";
import { projectSnapshotSchema, snapshotSectionSchemas } from "./index";

describe("slice-2 snapshot sections (Q-2-41, Q-2-42)", () => {
  it("registers subjects, looks, identities and the sheet cards/takes/attempts", () => {
    for (const k of ["subjects", "looks", "identities", "cards", "takes", "attempts"]) expect(snapshotSectionSchemas[k], k).toBeDefined();
  });
  it("parses a subject, look and identity section", () => {
    const s = snapshotSectionSchemas;
    const field = { value: null, source: "script", missing: true };
    expect(s["subjects"]!.safeParse([{ id: "s", kind: "prop", name: "Lamp", slug: "lamp", fields: { role: field }, node_id: "n" }]).success).toBe(true);
    expect(s["looks"]!.safeParse([{
      id: "l", subject_id: "s", name: "default", slug: "default", description: "", locked_sheet_asset_id: null, locked_at: null,
      voice_ref_asset_id: null, derived_from_look_id: null, panel_crops: null, variant_kind: null,
    }]).success).toBe(true);
    expect(s["identities"]!.safeParse([{
      id: "i", look_id: "l", provider: "byteplus", kind: "byteplus_asset", external_id: null, external_group_id: null, status: "pending",
      source_asset_id: "a", error: null, created_at: 1, updated_at: 1,
    }]).success).toBe(true);
    expect(s["subjects"]!.safeParse([{ id: "s" }]).success).toBe(false);
  });
  it("the composed snapshot schema requires the new keys", () => {
    const shape = (projectSnapshotSchema() as unknown as { shape: Record<string, unknown> }).shape;
    for (const k of ["subjects", "looks", "identities", "cards", "takes", "attempts"]) expect(shape[k], k).toBeDefined();
  });
  it("registers the shots section (S2-T04d) with the ShotSnapshotSchema row shape", () => {
    const s = snapshotSectionSchemas["shots"];
    expect(s).toBeDefined();
    expect((projectSnapshotSchema() as unknown as { shape: Record<string, unknown> }).shape["shots"]).toBeDefined();
    const shot = {
      id: "h", scene_id: "sc", order_key: "a", folder_name: "SH01", duration_sec: 5, model_id: null, settings: {}, spec: {},
      prompt_override: null, chain_prev: false, stale_chain_at: null, status: "draft_spec", approved_at: null,
    };
    expect(s!.safeParse([shot]).success).toBe(true);
    expect(s!.safeParse([{ ...shot, chain_prev: 0 }]).success).toBe(false);
  });
});
