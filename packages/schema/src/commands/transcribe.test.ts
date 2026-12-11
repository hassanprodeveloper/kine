import { describe, expect, it } from "vitest";
import { commandSchemas } from "./index";
import { querySchemas } from "../queries";
import { eventSchemas } from "../events";
import { TRANSCRIBE_MODEL_IDS } from "./transcribe";

describe("transcribe commands, query and event (E8-T01b)", () => {
  it("model ids", () => {
    expect(TRANSCRIBE_MODEL_IDS).toEqual(["whisper-tiny", "whisper-small", "whisper-large-v3-turbo"]);
  });
  it("transcribe.downloadModel", () => {
    const c = commandSchemas["transcribe.downloadModel"]!;
    expect(c.payload.safeParse({ modelId: "whisper-small" }).success).toBe(true);
    expect(c.payload.safeParse({ modelId: "whisper-medium" }).success).toBe(false);
    expect(c.payload.safeParse({ modelId: "whisper-small", url: "https://x" }).success).toBe(false);
    expect(c.result.safeParse({ state: "downloading" }).success).toBe(true);
    expect(c.result.safeParse({ state: "nope" }).success).toBe(false);
  });
  it("transcribe.cancelDownload and removeModel", () => {
    expect(commandSchemas["transcribe.cancelDownload"]!.result.safeParse({ cancelled: true }).success).toBe(true);
    expect(commandSchemas["transcribe.removeModel"]!.result.safeParse({ removed: false }).success).toBe(true);
    expect(commandSchemas["transcribe.removeModel"]!.payload.safeParse({}).success).toBe(false);
  });
  it("transcribe.models", () => {
    const q = querySchemas["transcribe.models"]!;
    expect(q.payload.safeParse({}).success).toBe(true);
    const model = { id: "whisper-small", name: "Small", description: "d", totalBytes: 10, state: "absent", receivedBytes: 0 };
    expect(q.result.safeParse({ models: [model], defaultModelId: "whisper-small" }).success).toBe(true);
    expect(q.result.safeParse({ models: [{ ...model, state: "failed", error: "Model file check failed" }], defaultModelId: "whisper-small" }).success).toBe(true);
    expect(q.result.safeParse({ models: [{ ...model, state: "weird" }], defaultModelId: "whisper-small" }).success).toBe(false);
  });
  it("transcribe.model event", () => {
    const e = eventSchemas["transcribe.model"]!;
    expect(e.safeParse({ modelId: "whisper-tiny", state: "downloading", receivedBytes: 1, totalBytes: 2 }).success).toBe(true);
    expect(e.safeParse({ modelId: "whisper-tiny", state: "failed", receivedBytes: 1, totalBytes: 2, error: "x" }).success).toBe(true);
    expect(e.safeParse({ modelId: "x", state: "ready", receivedBytes: 1, totalBytes: 2 }).success).toBe(false);
    expect(e.safeParse({ modelId: "whisper-tiny", state: "ready", receivedBytes: 1, totalBytes: 2, url: "https://x" }).success).toBe(false);
  });
  it("transcribe.run and cancel (E8-T01c)", () => {
    const c = commandSchemas["transcribe.run"]!;
    expect(c.payload.safeParse({ assetIds: ["a"], modelId: "whisper-small", language: "auto" }).success).toBe(true);
    expect(c.payload.safeParse({ assetIds: [], modelId: "whisper-small", language: "en" }).success).toBe(false);
    expect(c.payload.safeParse({ assetIds: ["a", "a"], modelId: "whisper-small", language: "en" }).success).toBe(false);
    expect(c.payload.safeParse({ assetIds: Array.from({ length: 201 }, (_, i) => `a${i}`), modelId: "whisper-small", language: "en" }).success).toBe(false);
    expect(c.payload.safeParse({ assetIds: ["a"], modelId: "whisper-small", language: "xx" }).success).toBe(false);
    expect(c.result.safeParse({ runId: "r1" }).success).toBe(true);
    expect(commandSchemas["transcribe.cancel"]!.payload.safeParse({ runId: "r1" }).success).toBe(true);
    expect(commandSchemas["transcribe.cancel"]!.result.safeParse({ cancelled: false }).success).toBe(true);
  });
  it("transcribe.result and transcribe.progress (E8-T01c)", () => {
    const q = querySchemas["transcribe.result"]!;
    expect(q.result.safeParse({ state: "done", transcripts: [{ assetId: "a", segments: [{ text: "hi", startMs: 0, endMs: 900 }] }] }).success).toBe(true);
    expect(q.result.safeParse({ state: "failed", transcripts: [], error: "Transcription stopped unexpectedly" }).success).toBe(true);
    expect(q.result.safeParse({ state: "paused", transcripts: [] }).success).toBe(false);
    const e = eventSchemas["transcribe.progress"]!;
    expect(e.safeParse({ runId: "r", state: "running", doneAssets: 1, totalAssets: 2, pct: 50 }).success).toBe(true);
    expect(e.safeParse({ runId: "r", state: "running", doneAssets: 1, totalAssets: 2, pct: 101 }).success).toBe(false);
    expect(e.safeParse({ runId: "r", state: "running", doneAssets: 1, totalAssets: 2, pct: 5, segments: [] }).success).toBe(false);
  });
});
