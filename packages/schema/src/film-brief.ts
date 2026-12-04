import * as z from "zod";

// The film brief (DL-97 (1)): ids only. Labels, defaults and style seeds live in core `film/presets.ts`.
export const FILM_TYPES = ["drama", "romance", "comedy", "action_thriller", "horror", "scifi_fantasy", "mystery_crime", "documentary", "commercial_ad", "music_video", "other"] as const;
export const VISUAL_STYLES = ["cinematic_realism", "documentary_natural", "animation_3d", "anime", "cartoon_2d", "stop_motion", "illustrated", "noir", "vintage_film", "graphic_novel", "custom"] as const;
export const TONES = ["warm", "tense", "playful", "dark", "hopeful", "epic", "calm", "quirky"] as const;
export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "2.39:1"] as const;
export const FILM_LENGTHS = ["short", "medium", "long"] as const;

export const FilmTypeSchema = z.enum(FILM_TYPES);
export const VisualStyleSchema = z.enum(VISUAL_STYLES);
export const ToneSchema = z.enum(TONES);
export const AspectRatioSchema = z.enum(ASPECT_RATIOS);
export const FilmLengthSchema = z.enum(FILM_LENGTHS);

/** The brief's coarse length from the exact length in seconds: up to 10 minutes short, up to 1 hour medium, longer long; no length means short. */
export function filmLengthFor(lengthSec: number | null | undefined): (typeof FILM_LENGTHS)[number] {
  if (lengthSec === null || lengthSec === undefined || lengthSec <= 600) return "short";
  return lengthSec <= 3600 ? "medium" : "long";
}

export const FilmBriefSchema = z
  .strictObject({
    description: z.string().max(500).optional(),
    type: FilmTypeSchema,
    typeOther: z.string().trim().min(1).optional(),
    style: VisualStyleSchema,
    styleCustom: z.string().trim().min(1).optional(),
    aspectRatio: AspectRatioSchema,
    tone: z.array(ToneSchema).max(3),
    length: FilmLengthSchema,
  })
  .refine((b) => b.type !== "other" || b.typeOther !== undefined, { path: ["typeOther"], message: "typeOther is required when type is other" })
  .refine((b) => b.style !== "custom" || b.styleCustom !== undefined, { path: ["styleCustom"], message: "styleCustom is required when style is custom" });
export type FilmBrief = z.output<typeof FilmBriefSchema>;

/** The film guide (DL-97 (4)): six fixed `##` sections in this order, at most `GUIDE_MAX_WORDS` words. Shared by core validation and the template. */
export const GUIDE_HEADINGS = ["Film", "Visual style", "Writing scripts", "Prompting characters", "Prompting scenes and shots", "Do not"] as const;
export const GUIDE_MAX_WORDS = 800;
