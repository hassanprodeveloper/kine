import { describe, expect, it } from "vitest";
import { VOLUME_DB_MIN, VOLUME_DB_MAX, RETIME_MIN, RETIME_MAX, defaultTextStyle, EditorProjectSchema, EditorTextStyleSchema, emptyEditorProject, identityTransform, EditorSaveCommandPayloadSchema, EditorSyncChangeSchema, EditorSyncOfferSchema, EditorWaveformSchema, EditorSaveWaveformCommandPayloadSchema } from "./index";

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
  it("writes version 5, refuses version 3 (the store migrates it) and version 6", () => {
    expect(emptyEditorProject().version).toBe(5);
    expect(EditorProjectSchema.safeParse(emptyEditorProject()).success).toBe(true);
    expect(EditorProjectSchema.safeParse({ ...emptyEditorProject(), version: 3 }).success).toBe(false);
    expect(EditorProjectSchema.safeParse({ ...emptyEditorProject(), version: 6 }).success).toBe(false);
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

const meta = { startTime: 0, duration: 10, trimStart: 0, trimEnd: 0, hidden: false, origin: "user" };
const tf = { x: 10, y: -20, scaleX: 1.5, scaleY: 0.5, rotate: 45 };
const style = {
  fontFamily: "Arial", fontSize: 15, color: "#ffffff", textAlign: "center", fontWeight: "normal", fontStyle: "normal",
  textDecoration: "none", letterSpacing: 0, lineHeight: 1.2,
  background: { enabled: false, color: "#000000", cornerRadius: 0, paddingX: 30, paddingY: 42, offsetX: 0, offsetY: 0 },
};
const text = (over: Record<string, unknown> = {}) => ({ id: "t", name: "t", type: "text", content: "x", ...meta, ...over });
const sticker = (over: Record<string, unknown> = {}) => ({ id: "s", name: "s", type: "sticker", stickerId: "shapes:star", ...meta, ...over });
const graphic = (over: Record<string, unknown> = {}) => ({ id: "g", name: "g", type: "graphic", definitionId: "star", params: { points: 5, fill: "#fff", on: true }, ...meta, ...over });
const ok = (p: unknown) => EditorProjectSchema.safeParse(p).success;

describe("editor project v4 overlays (A-E6-1)", () => {
  it("parses every new field", () => {
    const p = emptyEditorProject();
    const doc = {
      ...p,
      tracks: {
        ...p.tracks,
        main: { ...p.tracks.main, elements: [clip({ transform: tf, opacity: 0.5 })] },
        overlay: [{ id: "o1", name: "O", muted: false, hidden: false, elements: [
          text({ transform: tf, opacity: 1, style }), sticker({ transform: tf, opacity: 0 }), graphic({ transform: tf, opacity: 0.2 }),
          { id: "i", name: "i", type: "image", assetId: "a", ...meta, transform: tf, opacity: 0.3 },
        ] }],
      },
    };
    expect(ok(doc)).toBe(true);
  });
  it("a v3-shaped element (no transform, no style) parses at v4", () => {
    expect(ok(withOverlay(text()))).toBe(true);
    expect(ok(withMain(clip()))).toBe(true);
  });
  it("refuses bad values", () => {
    expect(ok(withOverlay(text({ transform: { ...tf, scaleX: 0 } })))).toBe(false);
    expect(ok(withOverlay(text({ transform: { ...tf, x: Infinity } })))).toBe(false);
    expect(ok(withOverlay(text({ transform: { x: 0 } })))).toBe(false);
    expect(ok(withOverlay(text({ opacity: 1.5 })))).toBe(false);
    expect(ok(withOverlay(text({ style: { ...style, fontSize: 4 } })))).toBe(false);
    expect(ok(withOverlay(text({ style: { ...style, fontSize: 301 } })))).toBe(false);
    expect(ok(withOverlay(text({ style: { ...style, color: "red" } })))).toBe(false);
    expect(ok(withOverlay(text({ style: { ...style, textAlign: "justify" } })))).toBe(false);
    expect(ok(withOverlay(sticker({ stickerId: "star" })))).toBe(false);
    expect(ok(withOverlay(graphic({ definitionId: "hexagon" })))).toBe(false);
    expect(ok(withOverlay(graphic({ params: { a: [1] } })))).toBe(false);
  });
  it("audio and placeholder take neither transform nor opacity", () => {
    const a = { id: "a", name: "a", type: "audio", assetId: "x", muted: false, ...meta };
    const audioDoc = (el: unknown) => { const p = emptyEditorProject(); return { ...p, tracks: { ...p.tracks, audio: [{ id: "a1", name: "A", muted: false, hidden: false, elements: [el] }] } }; };
    expect(ok(audioDoc(a))).toBe(true);
    expect(ok(audioDoc({ ...a, opacity: 1 }))).toBe(false);
    expect(ok(audioDoc({ ...a, transform: tf }))).toBe(false);
  });
  it("track rules: main refuses sticker, graphic and text; overlay admits them; audio only audio", () => {
    expect(ok(withMain(sticker()))).toBe(false);
    expect(ok(withMain(graphic()))).toBe(false);
    expect(ok(withMain(text()))).toBe(false);
    expect(ok(withOverlay(sticker()))).toBe(true);
    expect(ok(withOverlay(graphic()))).toBe(true);
    const p = emptyEditorProject();
    expect(ok({ ...p, tracks: { ...p.tracks, audio: [{ id: "a1", name: "A", muted: false, hidden: false, elements: [sticker()] }] } })).toBe(false);
  });
  it("identityTransform and defaultTextStyle", () => {
    expect(identityTransform()).toEqual({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 });
    expect(EditorTextStyleSchema.safeParse(defaultTextStyle()).success).toBe(true);
    expect(defaultTextStyle()).toEqual(style);
  });
});

describe("editor project v5 audio fields (A-E5-2)", () => {
  const b = { name: "", startTime: 0, duration: 120000, trimStart: 0, trimEnd: 0, hidden: false, origin: "user" as const };
  const credit = { source: "freesound", soundId: 7, name: "n", author: "a", license: "cc0", licenseName: "CC0", url: "https://freesound.org/s/7/" };
  const vid = (extra: object = {}) => ({ ...b, id: "v", type: "video", assetId: "a", muted: false, source: null, ...extra });
  const aud = (extra: object = {}) => ({ ...b, id: "au", type: "audio", assetId: "a", muted: false, ...extra });
  const ok = (main: object[], audio: object[] = []) => {
    const p = emptyEditorProject();
    return EditorProjectSchema.safeParse({ ...p, tracks: { ...p.tracks, main: { ...p.tracks.main, elements: main }, audio: audio.length ? [{ id: "t", name: "t", muted: false, hidden: false, elements: audio }] : [] } }).success;
  };
  it("exports the limits", () => {
    expect([VOLUME_DB_MIN, VOLUME_DB_MAX, RETIME_MIN, RETIME_MAX]).toEqual([-60, 20, 0.01, 5]);
  });
  it("parses every new field", () => {
    expect(ok([vid({ volume: -12, retime: { rate: 2 }, sourceAudio: false })], [aud({ volume: 20, retime: { rate: 0.01 }, credit })])).toBe(true);
  });
  it("parses a document without the fields", () => {
    expect(ok([vid()], [aud()])).toBe(true);
  });
  it.each([
    ["volume 21", vid({ volume: 21 })],
    ["volume -61", vid({ volume: -61 })],
    ["rate 0", vid({ retime: { rate: 0 } })],
    ["rate 6", vid({ retime: { rate: 6 } })],
  ])("refuses %s", (_n, el) => {
    expect(ok([el])).toBe(false);
  });
  it.each([
    ["license cc-by-nc", aud({ credit: { ...credit, license: "cc-by-nc" } })],
    ["fractional soundId", aud({ credit: { ...credit, soundId: 1.5 } })],
    ["audio volume 21", aud({ volume: 21 })],
  ])("refuses audio %s", (_n, el) => {
    expect(ok([], [el])).toBe(false);
  });
});

describe("EditorWaveformSchema (E5-T03a)", () => {
  const ok = { version: 1, bucketsPerSecond: 100, durationMs: 1000, peaks: [0, 128, 255] };
  it("accepts a summary and the save payload", () => {
    expect(EditorWaveformSchema.safeParse(ok).success).toBe(true);
    expect(EditorSaveWaveformCommandPayloadSchema.safeParse({ assetId: "a", summary: ok }).success).toBe(true);
  });
  it.each([
    ["version", { version: 2 }],
    ["rate", { bucketsPerSecond: 50 }],
    ["duration", { durationMs: 0 }],
    ["empty peaks", { peaks: [] }],
    ["peak 256", { peaks: [256] }],
    ["float peak", { peaks: [1.5] }],
    ["extra key", { extra: 1 }],
  ])("refuses %s", (_n, over) => {
    expect(EditorWaveformSchema.safeParse({ ...ok, ...over }).success).toBe(false);
  });
});
