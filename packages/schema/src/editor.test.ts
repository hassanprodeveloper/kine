import { describe, expect, it } from "vitest";
import { EditorProjectSchema, emptyEditorProject, EditorSaveCommandPayloadSchema } from "./index";

const clip = (over: Record<string, unknown> = {}) => ({
  id: "e1", name: "c", type: "video", startTime: 0, duration: 120000, trimStart: 0, trimEnd: 0,
  hidden: false, origin: "auto", assetId: "a1", muted: false, source: null, ...over,
});
const withMain = (el: unknown) => {
  const p = emptyEditorProject();
  return { ...p, tracks: { ...p.tracks, main: { ...p.tracks.main, elements: [el] } } };
};
const withOverlay = (el: unknown) => {
  const p = emptyEditorProject();
  return { ...p, tracks: { ...p.tracks, overlay: [{ id: "o1", name: "O", muted: false, hidden: false, elements: [el] }] } };
};

describe("editor project", () => {
  it("parses the empty project", () => {
    expect(EditorProjectSchema.safeParse(emptyEditorProject()).success).toBe(true);
  });
  it("parses a video clip on main", () => {
    expect(EditorProjectSchema.safeParse(withMain(clip())).success).toBe(true);
  });
  it("rejects a float startTime", () => {
    expect(EditorProjectSchema.safeParse(withMain(clip({ startTime: 1.5 }))).success).toBe(false);
  });
  it("rejects duration 0", () => {
    expect(EditorProjectSchema.safeParse(withMain(clip({ duration: 0 }))).success).toBe(false);
  });
  it("rejects a text element on main", () => {
    const t = { id: "t", name: "t", type: "text", startTime: 0, duration: 10, trimStart: 0, trimEnd: 0, hidden: false, origin: "user", content: "x" };
    expect(EditorProjectSchema.safeParse(withMain(t)).success).toBe(false);
  });
  it("rejects an audio element on an overlay track", () => {
    const a = { id: "a", name: "a", type: "audio", startTime: 0, duration: 10, trimStart: 0, trimEnd: 0, hidden: false, origin: "user", assetId: "x", muted: false };
    expect(EditorProjectSchema.safeParse(withOverlay(a)).success).toBe(false);
  });
  it("rejects an unknown field", () => {
    expect(EditorProjectSchema.safeParse({ ...emptyEditorProject(), extra: 1 }).success).toBe(false);
    expect(EditorProjectSchema.safeParse(withMain(clip({ extra: 1 }))).success).toBe(false);
  });
  it("rejects version 2", () => {
    expect(EditorProjectSchema.safeParse({ ...emptyEditorProject(), version: 2 }).success).toBe(false);
  });
  it("editor.save payload defaults origin to user", () => {
    const r = EditorSaveCommandPayloadSchema.parse({ project: emptyEditorProject(), baseRev: 0 });
    expect(r.origin).toBe("user");
  });
});
