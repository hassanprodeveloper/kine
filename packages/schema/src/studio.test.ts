import { describe, expect, it } from "vitest";
import { commandSchemas } from "./commands";
import { querySchemas } from "./queries";

const ULID = "01HZX3J5K7M9N2P4Q6R8S0T1V2";
const cmd = (n: string) => commandSchemas[n]!;

describe("studio commands", () => {
  it("generate round-trips and applies defaults", () => {
    const p = cmd("studio.generate").payload.parse({ modality: "image", modelId: "m", prompt: "a cat" });
    expect(p).toEqual({ modality: "image", modelId: "m", prompt: "a cat", options: {}, references: [], refine: false });
    expect(cmd("studio.generate").result.parse({ submissionId: ULID, takeIds: [ULID] })).toEqual({ submissionId: ULID, takeIds: [ULID] });
    expect(cmd("studio.generate").payload.safeParse({ modality: "audio", modelId: "m", prompt: "x" }).success).toBe(false);
  });
  it("attach takes a file only; take source is not added", () => {
    expect(cmd("studio.attach").payload.safeParse({ source: "file", path: "/a.png" }).success).toBe(true);
    expect(cmd("studio.attach").payload.safeParse({ source: "take", takeId: ULID }).success).toBe(false);
    expect(cmd("studio.attach").payload.safeParse({ source: "file" }).success).toBe(true); // A-56: the engine opens the picker
    const r = { assetId: "a", kind: "video", durationMs: 5 };
    expect(cmd("studio.attach").result.parse(r)).toEqual(r);
    expect(cmd("studio.attach").result.parse(null)).toBeNull(); // cancelled picker
  });
  it("favorite and retry round-trip", () => {
    expect(cmd("studio.favorite").payload.parse({ takeId: ULID, favorite: true })).toEqual({ takeId: ULID, favorite: true });
    expect(cmd("studio.favorite").payload.safeParse({ takeId: ULID }).success).toBe(false);
    expect(cmd("studio.retry").payload.parse({ takeId: ULID })).toEqual({ takeId: ULID });
  });
  it("does not add rerun, delete or download (Q9)", () => {
    for (const n of ["studio.rerun", "studio.delete", "studio.download", "studio.preflight"]) expect(n in commandSchemas).toBe(false);
  });
});

describe("studio queries", () => {
  const q = (n: string) => querySchemas[n]!;
  it("history payload bounds limit and keeps favorites separate", () => {
    const ok = { type: "all", favorites: true, limit: 60 };
    expect(q("studio.history").payload.parse(ok)).toEqual(ok);
    expect(q("studio.history").payload.safeParse({ ...ok, limit: 61 }).success).toBe(false);
    expect(q("studio.history").payload.safeParse({ ...ok, type: "favorites" }).success).toBe(false);
  });
  it("history result round-trips", () => {
    const r = {
      items: [{ takeId: ULID, submissionId: ULID, modality: "video", modelId: "m", status: "generating", providerStatus: "queued", favorite: false, posterAssetId: null, outputAssetId: null, promptHead: "p", createdAt: 1 }],
      nextCursor: null,
      total: 1,
    };
    expect(q("studio.history").result.parse(r)).toEqual(r);
  });
  it("models round-trips", () => {
    const r = { models: [{ id: "m", label: "M", provider: "byteplus", modality: "image", specs: [{ key: "ratio", label: "Ratio", values: ["1:1"], default: "1:1" }] }] };
    expect(q("studio.models").payload.parse({ modality: "image" })).toEqual({ modality: "image" });
    expect(q("studio.models").result.parse(r)).toEqual(r);
  });
});
