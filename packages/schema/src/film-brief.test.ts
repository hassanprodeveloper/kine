import { describe, expect, it } from "vitest";
import { ASPECT_RATIOS, FILM_LENGTHS, FILM_TYPES, FilmBriefSchema, filmLengthFor, TONES, VISUAL_STYLES } from "./film-brief";
import { ProjectCreatePayloadSchema } from "./commands/project";
import { FilmUpdateBriefPayloadSchema } from "./commands/film";

const base = { type: "drama", style: "anime", aspectRatio: "16:9", tone: ["warm"], length: "short" } as const;

describe("film brief (DL-97)", () => {
  it("id lists match DL-97", () => {
    expect([...FILM_TYPES]).toEqual(["drama", "romance", "comedy", "action_thriller", "horror", "scifi_fantasy", "mystery_crime", "documentary", "commercial_ad", "music_video", "other"]);
    expect([...VISUAL_STYLES]).toEqual(["cinematic_realism", "documentary_natural", "animation_3d", "anime", "cartoon_2d", "stop_motion", "illustrated", "noir", "vintage_film", "graphic_novel", "custom"]);
    expect([...TONES]).toEqual(["warm", "tense", "playful", "dark", "hopeful", "epic", "calm", "quirky"]);
    expect([...ASPECT_RATIOS]).toEqual(["16:9", "9:16", "1:1", "2.39:1"]);
    expect([...FILM_LENGTHS]).toEqual(["short", "medium", "long"]);
  });
  it("requires typeOther for other and styleCustom for custom", () => {
    expect(FilmBriefSchema.safeParse({ ...base, type: "other" }).success).toBe(false);
    expect(FilmBriefSchema.safeParse({ ...base, type: "other", typeOther: "Trailer" }).success).toBe(true);
    expect(FilmBriefSchema.safeParse({ ...base, style: "custom" }).success).toBe(false);
    expect(FilmBriefSchema.safeParse({ ...base, style: "custom", styleCustom: "Woodcut" }).success).toBe(true);
  });
  it("rejects 4 tones and a description over 500 chars", () => {
    expect(FilmBriefSchema.safeParse({ ...base, tone: ["warm", "tense", "dark", "calm"] }).success).toBe(false);
    expect(FilmBriefSchema.safeParse({ ...base, description: "x".repeat(501) }).success).toBe(false);
    expect(FilmBriefSchema.safeParse({ ...base, description: "x".repeat(500) }).success).toBe(true);
  });
  it("round-trips a full brief", () => {
    const full = { description: "A story", type: "other", typeOther: "Trailer", style: "custom", styleCustom: "Woodcut", aspectRatio: "2.39:1", tone: ["warm", "epic", "calm"], length: "long" };
    expect(FilmBriefSchema.parse(JSON.parse(JSON.stringify(FilmBriefSchema.parse(full))))).toEqual(full);
  });
  it("project.create still parses {name}; film.updateBrief takes applyStyle", () => {
    expect(ProjectCreatePayloadSchema.safeParse({ name: "A" }).success).toBe(true);
    expect(ProjectCreatePayloadSchema.safeParse({ name: "A", brief: base, defaultVideoModel: "m" }).success).toBe(true);
    expect(FilmUpdateBriefPayloadSchema.safeParse({ brief: base, applyStyle: true }).success).toBe(true);
    expect(FilmUpdateBriefPayloadSchema.safeParse({ brief: base }).success).toBe(false);
  });
});

describe('filmLengthFor', () => {
  it('maps the exact length to the coarse one', () => {
    expect(filmLengthFor(null)).toBe('short');
    expect(filmLengthFor(300)).toBe('short');
    expect(filmLengthFor(600)).toBe('short');
    expect(filmLengthFor(601)).toBe('medium');
    expect(filmLengthFor(3600)).toBe('medium');
    expect(filmLengthFor(5400)).toBe('long');
  });
});
