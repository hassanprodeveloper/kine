import { describe, expect, it } from "vitest";
import {
  ExportRenderAbortSchema, ExportRenderFinishSchema, ExportRenderOpenSchema, ExportRenderStartVideoSchema, ExportRenderTargetSchema,
  ExportRenderWriteAudioSchema, ExportRenderWriteFrameSchema, RENDER_CHANNELS, RENDER_MAX_IN_FLIGHT, RENDER_SAMPLE_RATE,
} from "./export-render";

describe("export-render protocol (A-E4-4)", () => {
  it("has the A-E4-5 constants", () => {
    expect([RENDER_SAMPLE_RATE, RENDER_CHANNELS, RENDER_MAX_IN_FLIGHT]).toEqual([48000, 2, 2]);
  });
  it("accepts the call shapes and refuses unknown keys", () => {
    const buf = new ArrayBuffer(4);
    const cases: [{ safeParse(v: unknown): { success: boolean } }, object][] = [
      [ExportRenderOpenSchema, { projectId: "p", exportId: "e" }],
      [ExportRenderWriteAudioSchema, { exportId: "e", pcm: buf }],
      [ExportRenderStartVideoSchema, { exportId: "e" }],
      [ExportRenderWriteFrameSchema, { exportId: "e", rgba: buf }],
      [ExportRenderFinishSchema, { exportId: "e" }],
      [ExportRenderAbortSchema, { exportId: "e" }],
      [ExportRenderTargetSchema, { width: 1280, height: 720, fps: 24, durationFrames: 48, sampleRate: 48000, channels: 2 }],
    ];
    for (const [s, v] of cases) {
      expect(s.safeParse(v).success).toBe(true);
      expect(s.safeParse({ ...v, extra: 1 }).success).toBe(false);
    }
  });
  it("refuses a bad target and non-buffer payloads", () => {
    expect(ExportRenderTargetSchema.safeParse({ width: 1280, height: 720, fps: 24, durationFrames: 48, sampleRate: 44100, channels: 2 }).success).toBe(false);
    expect(ExportRenderWriteFrameSchema.safeParse({ exportId: "e", rgba: "x" }).success).toBe(false);
    expect(ExportRenderOpenSchema.safeParse({ projectId: "", exportId: "e" }).success).toBe(false);
  });
});
