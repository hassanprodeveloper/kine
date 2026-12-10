import * as z from "zod";

// Per-film editor project (E0-T03, DL-134, 03 §3-§4). Time is integer ticks, never float seconds.
export const TICKS_PER_SECOND = 120_000;
export const EDITOR_PROJECT_VERSION = 3;

export const MediaTimeSchema = z.number().int().nonnegative();
export type MediaTime = z.infer<typeof MediaTimeSchema>;

export const EditorOriginSchema = z.enum(["auto", "user"]);
export type EditorOrigin = z.infer<typeof EditorOriginSchema>;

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
    type: z.literal("video"),
    assetId: z.string().min(1),
    muted: z.boolean(),
    source: EditorSourceLinkSchema.nullable(),
  }),
  z.strictObject({ ...elementBase, type: z.literal("image"), assetId: z.string().min(1) }),
  z.strictObject({ ...elementBase, type: z.literal("audio"), assetId: z.string().min(1), muted: z.boolean() }),
  z.strictObject({ ...elementBase, type: z.literal("text"), content: z.string() }),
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
