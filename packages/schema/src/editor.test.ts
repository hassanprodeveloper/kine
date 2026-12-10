import { describe, expect, it } from "vitest";
import { EditorProjectSchema, emptyEditorProject, EditorSaveCommandPayloadSchema, EditorSyncChangeSchema, EditorSyncOfferSchema } from "./index";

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
  it("rejects version 4 and parses the v3 literal", () => {
    expect(EditorProjectSchema.safeParse({ ...emptyEditorProject(), version: 4 }).success).toBe(false);
    expect(EditorProjectSchema.safeParse({ ...emptyEditorProject(), version: 3 }).success).toBe(true);
  });
  it("excluded defaults to [] and refuses a duplicate pair", () => {
    const rest: Record<string, unknown> = { ...emptyEditorProject() };
    delete rest.excluded;
    expect(EditorProjectSchema.parse(rest).excluded).toEqual([]);
    const r = EditorProjectSchema.safeParse({ ...emptyEditorProject(), excluded: [{ shotId: "s", cardId: "c" }, { shotId: "s", cardId: "c" }] });
    expect(r.success).toBe(false);
    expect(JSON.stringify(r)).toContain("duplicate excluded s/c");
    expect(EditorProjectSchema.safeParse({ ...emptyEditorProject(), excluded: [{ shotId: "s", cardId: "c" }, { shotId: "s", cardId: "d" }] }).success).toBe(true);
  });
  it("parses a placeholder on main; rejects it on overlay, with origin user, and with a duplicate id", () => {
    const ph = (over: Record<string, unknown> = {}) => ({
      id: "clip-s1", name: "S001_SH01", type: "placeholder", startTime: 0, duration: 120000, trimStart: 0, trimEnd: 0,
      hidden: false, origin: "auto", shotId: "s1", sceneId: "sc1", ...over,
    });
    expect(EditorProjectSchema.safeParse(withMain(ph())).success).toBe(true);
    expect(EditorProjectSchema.safeParse(withOverlay(ph())).success).toBe(false);
    expect(EditorProjectSchema.safeParse(withMain(ph({ origin: "user" }))).success).toBe(false);
    const dup = emptyEditorProject();
    dup.tracks.main.elements = [ph(), ph({ startTime: 120000 })] as never;
    expect(EditorProjectSchema.safeParse(dup).success).toBe(false);
  });
  it("editor.save payload defaults origin to user", () => {
    const r = EditorSaveCommandPayloadSchema.parse({ project: emptyEditorProject(), baseRev: 0 });
    expect(r.origin).toBe("user");
  });
  it("parses a sync change and rejects an unknown kind", () => {
    expect(EditorSyncChangeSchema.safeParse({ kind: "insert", elementId: "e", name: "n" }).success).toBe(true);
    expect(EditorSyncChangeSchema.safeParse({ kind: "swap", elementId: "e", name: "n" }).success).toBe(false);
  });
  it("parses a sync offer with a null or string newName and rejects an unknown kind", () => {
    const o = { id: "remove:e", kind: "remove", elementId: "e", name: "n", newName: null };
    expect(EditorSyncOfferSchema.safeParse(o).success).toBe(true);
    expect(EditorSyncOfferSchema.safeParse({ ...o, kind: "swap", newName: "m" }).success).toBe(true);
    expect(EditorSyncOfferSchema.safeParse({ ...o, kind: "insert" }).success).toBe(false);
  });
});
