import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";
import { querySchemas } from "../queries/index";
import { ExportJobRowSchema } from "../entities";

const ulid = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const cmd = (n: string) => commandSchemas[n]!;

describe("export contracts", () => {
  it("export.takes accepts the three scopes and rejects unknown scope or format", () => {
    const p = cmd("export.takes").payload;
    for (const scope of [{ kind: "project" }, { kind: "scenes", sceneIds: [ulid] }, { kind: "selection", cardIds: [ulid] }]) {
      expect(p.safeParse({ scope, format: "mp4_h264" }).success).toBe(true);
    }
    expect(p.safeParse({ scope: { kind: "all" }, format: "mp4_h264" }).success).toBe(false);
    expect(p.safeParse({ scope: { kind: "project" }, format: "gif" }).success).toBe(false);
    expect(p.safeParse({ scope: { kind: "scenes", sceneIds: [] }, format: "mp4_h264" }).success).toBe(false);
    expect(cmd("export.takes").result.parse({ exportId: "e" })).toEqual({ exportId: "e" });
  });
  it("export.timeline takes edl or fcpxml only", () => {
    const p = cmd("export.timeline").payload;
    expect(p.safeParse({ format: "edl", scope: { kind: "project" } }).success).toBe(true);
    expect(p.safeParse({ format: "fcpxml", scope: { kind: "project" } }).success).toBe(true);
    expect(p.safeParse({ format: "mp4_h264", scope: { kind: "project" } }).success).toBe(false);
    expect(p.safeParse({ format: "edl", scope: { kind: "x" } }).success).toBe(false);
  });
  it("export.cancel and export.formats", () => {
    expect(cmd("export.cancel").payload.safeParse({ exportId: "e" }).success).toBe(true);
    const q = querySchemas["export.formats"]!;
    expect(q.payload.safeParse({}).success).toBe(true);
    const r = { formats: [{ format: "mp4_h265", available: false, reason: "Not available on this computer" }, { format: "mp4_h264", available: true }] };
    expect(q.result.parse(r)).toEqual(r);
    expect(q.result.safeParse({ formats: [{ format: "avi", available: true }] }).success).toBe(false);
  });
  it("export_job row schema rejects unknown kind and state", () => {
    const row = { id: "e", kind: "clips", params_json: "{}", state: "queued", progress: 0, out_dir: null, tmp_rel_path: "tmp/export-e", out_rel_path: null, error_json: null, created_at: 1, updated_at: 1, finished_at: null };
    expect(ExportJobRowSchema.safeParse(row).success).toBe(true);
    expect(ExportJobRowSchema.safeParse({ ...row, kind: "mov" }).success).toBe(false);
    expect(ExportJobRowSchema.safeParse({ ...row, state: "paused" }).success).toBe(false);
    expect(ExportJobRowSchema.safeParse({ ...row, progress: 101 }).success).toBe(false);
  });
});
