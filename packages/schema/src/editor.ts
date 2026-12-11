import * as z from "zod";

// Per-film editor project (E0-T03, DL-134, 03 §3-§4). Time is integer ticks, never float seconds.
export const TICKS_PER_SECOND = 120_000;
export const EDITOR_PROJECT_VERSION = 5;

// E5-T02a (A-E5-2): audio limits from upstream `timeline/audio-constants.ts` and `retime/rate.ts`.
export const VOLUME_DB_MIN = -60;
export const VOLUME_DB_MAX = 20;
export const RETIME_MIN = 0.01;
export const RETIME_MAX = 5;

export const MediaTimeSchema = z.number().int().nonnegative();
export type MediaTime = z.infer<typeof MediaTimeSchema>;

export const EditorOriginSchema = z.enum(["auto", "user"]);
export type EditorOrigin = z.infer<typeof EditorOriginSchema>;

// A-E6-1: x, y in reference pixels from the stage centre (+y down), scale factors > 0, rotate in degrees clockwise.
export const EditorTransformSchema = z.strictObject({
  x: z.number().finite(),
  y: z.number().finite(),
  scaleX: z.number().finite().positive(),
  scaleY: z.number().finite().positive(),
  rotate: z.number().finite(),
});
export type EditorTransform = z.infer<typeof EditorTransformSchema>;
export const identityTransform = (): EditorTransform => ({ x: 0, y: 0, scaleX: 1, scaleY: 1, rotate: 0 });

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const EditorTextStyleSchema = z.strictObject({
  fontFamily: z.string().min(1),
  fontSize: z.number().finite().min(5).max(300),
  color: hexColor,
  textAlign: z.enum(["left", "center", "right"]),
  fontWeight: z.enum(["normal", "bold"]),
  fontStyle: z.enum(["normal", "italic"]),
  textDecoration: z.enum(["none", "underline", "line-through"]),
  letterSpacing: z.number().finite(),
  lineHeight: z.number().finite().positive(),
  background: z.strictObject({
    enabled: z.boolean(),
    color: hexColor,
    cornerRadius: z.number().finite().nonnegative(),
    paddingX: z.number().finite(),
    paddingY: z.number().finite(),
    offsetX: z.number().finite(),
    offsetY: z.number().finite(),
  }),
});
export type EditorTextStyle = z.infer<typeof EditorTextStyleSchema>;
/** Upstream `DEFAULTS.text.element.params` (A-E6-1). */
export const defaultTextStyle = (): EditorTextStyle => ({
  fontFamily: "Arial",
  fontSize: 15,
  color: "#ffffff",
  textAlign: "center",
  fontWeight: "normal",
  fontStyle: "normal",
  textDecoration: "none",
  letterSpacing: 0,
  lineHeight: 1.2,
  background: { enabled: false, color: "#000000", cornerRadius: 0, paddingX: 30, paddingY: 42, offsetX: 0, offsetY: 0 },
});

export const EditorRetimeSchema = z.strictObject({ rate: z.number().finite().min(RETIME_MIN).max(RETIME_MAX) });
export type EditorRetime = z.infer<typeof EditorRetimeSchema>;
export const EditorCreditSchema = z.strictObject({
  source: z.literal("freesound"),
  soundId: z.number().int().positive(),
  name: z.string(),
  author: z.string(),
  license: z.enum(["cc0", "cc-by"]),
  licenseName: z.string(),
  url: z.string().url(),
});
export type EditorCredit = z.infer<typeof EditorCreditSchema>;
const volume = z.number().finite().min(VOLUME_DB_MIN).max(VOLUME_DB_MAX).optional();

const visual = { transform: EditorTransformSchema.optional(), opacity: z.number().min(0).max(1).optional() };

export const EditorSourceLinkSchema = z.strictObject({
  shotId: z.string().min(1),
  cardId: z.string().min(1),
  takeId: z.string().min(1),
  assetId: z.string().min(1),
});
export type EditorSourceLink = z.infer<typeof EditorSourceLinkSchema>;

const elementBase = {
  id: z.string().min(1),
  name: z.string(),
  startTime: MediaTimeSchema,
  duration: MediaTimeSchema.refine((n) => n > 0, "duration must be > 0"),
  trimStart: MediaTimeSchema,
  trimEnd: MediaTimeSchema,
  hidden: z.boolean(),
  origin: EditorOriginSchema,
};

export const EditorElementSchema = z.discriminatedUnion("type", [
  z.strictObject({
    ...elementBase,
    ...visual,
    type: z.literal("video"),
    assetId: z.string().min(1),
    muted: z.boolean(),
    source: EditorSourceLinkSchema.nullable(),
    volume,
    retime: EditorRetimeSchema.optional(),
    sourceAudio: z.boolean().optional(),
  }),
  z.strictObject({ ...elementBase, ...visual, type: z.literal("image"), assetId: z.string().min(1) }),
  z.strictObject({ ...elementBase, type: z.literal("audio"), assetId: z.string().min(1), muted: z.boolean(), volume, retime: EditorRetimeSchema.optional(), credit: EditorCreditSchema.optional() }),
  z.strictObject({ ...elementBase, ...visual, type: z.literal("text"), content: z.string(), style: EditorTextStyleSchema.optional() }),
  // E6-T01a (A-E6-1): overlay-only visual elements.
  z.strictObject({ ...elementBase, ...visual, type: z.literal("sticker"), stickerId: z.string().regex(/^[^:]+:.+$/) }),
  z.strictObject({
    ...elementBase,
    ...visual,
    type: z.literal("graphic"),
    definitionId: z.enum(["rectangle", "ellipse", "polygon", "star"]),
    params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])),
  }),
  // E2-T02: a "generating" slot for a shot without a ready take (main track, auto only).
  z.strictObject({ ...elementBase, type: z.literal("placeholder"), shotId: z.string().min(1), sceneId: z.string().min(1) }),
]);
export type EditorElement = z.infer<typeof EditorElementSchema>;

export const EditorTrackSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string(),
  muted: z.boolean(),
  hidden: z.boolean(),
  elements: z.array(EditorElementSchema),
});
export type EditorTrack = z.infer<typeof EditorTrackSchema>;

export const EditorMarkerSchema = z.strictObject({
  id: z.string().min(1),
  time: MediaTimeSchema,
  label: z.string(),
  sceneId: z.string().nullable(),
});

export const EditorExcludedSchema = z.strictObject({ shotId: z.string().min(1), cardId: z.string().min(1) });
export type EditorExcluded = z.infer<typeof EditorExcludedSchema>;

export const EditorProjectSchema = z
  .strictObject({
    version: z.literal(EDITOR_PROJECT_VERSION),
    tracks: z.strictObject({
      main: EditorTrackSchema,
      overlay: z.array(EditorTrackSchema),
      audio: z.array(EditorTrackSchema),
    }),
    markers: z.array(EditorMarkerSchema),
    excluded: z.array(EditorExcludedSchema).default([]),
  })
  .superRefine((p, ctx) => {
    const pairs = new Set<string>();
    p.excluded.forEach((x, i) => {
      const k = `${x.shotId}\u0000${x.cardId}`;
      if (pairs.has(k)) ctx.addIssue({ code: "custom", path: ["excluded", i], message: `duplicate excluded ${x.shotId}/${x.cardId}` });
      pairs.add(k);
    });
    const check = (track: EditorTrack, path: (string | number)[], ok: (t: string) => boolean, rule: string) =>
      track.elements.forEach((el, i) => {
        if (!ok(el.type)) ctx.addIssue({ code: "custom", path: [...path, "elements", i, "type"], message: `${el.type} not allowed on ${rule}` });
      });
    check(p.tracks.main, ["tracks", "main"], (t) => t === "video" || t === "image" || t === "placeholder", "main");
    p.tracks.overlay.forEach((t, i) => check(t, ["tracks", "overlay", i], (ty) => ty !== "placeholder", "overlay"));
    p.tracks.overlay.forEach((t, i) => check(t, ["tracks", "overlay", i], (ty) => ty !== "audio", "overlay"));
    p.tracks.audio.forEach((t, i) => check(t, ["tracks", "audio", i], (ty) => ty === "audio", "audio"));
    p.tracks.main.elements.forEach((el, i) => {
      if (el.type === "placeholder" && el.origin !== "auto") ctx.addIssue({ code: "custom", path: ["tracks", "main", "elements", i, "origin"], message: "placeholder must be origin auto" });
    });
    const ids = new Set<string>();
    [p.tracks.main, ...p.tracks.overlay, ...p.tracks.audio].forEach((t, ti) =>
      t.elements.forEach((el, i) => {
        if (ids.has(el.id)) ctx.addIssue({ code: "custom", path: ["tracks", ti, "elements", i, "id"], message: `duplicate element id ${el.id}` });
        ids.add(el.id);
      }),
    );
  });
export type EditorProject = z.infer<typeof EditorProjectSchema>;

// Sync results (E2-T01): what the reconciler changed, and what it only offers for user-edited clips.
export const EditorSyncChangeSchema = z.strictObject({
  kind: z.enum(["insert", "replace", "move", "remove"]),
  elementId: z.string().min(1),
  name: z.string(),
});
export type EditorSyncChange = z.infer<typeof EditorSyncChangeSchema>;

export const EditorSyncOfferSchema = z.strictObject({
  id: z.string().min(1),
  kind: z.enum(["swap", "move", "remove"]),
  elementId: z.string().min(1),
  name: z.string(),
  newName: z.string().nullable(),
});
export type EditorSyncOffer = z.infer<typeof EditorSyncOfferSchema>;

export function emptyEditorProject(): EditorProject {
  return {
    version: EDITOR_PROJECT_VERSION,
    tracks: { main: { id: "main", name: "Main", muted: false, hidden: false, elements: [] }, overlay: [], audio: [] },
    markers: [],
    excluded: [],
  };
}

/** E5-T03a (A-E5-5): the stored waveform summary of one source asset, 100 peaks per second, 0..255. */
export const EditorWaveformSchema = z.strictObject({
  version: z.literal(1),
  bucketsPerSecond: z.literal(100),
  durationMs: z.number().int().positive(),
  peaks: z.array(z.number().int().min(0).max(255)).min(1).max(360_000),
});
export type EditorWaveform = z.infer<typeof EditorWaveformSchema>;
