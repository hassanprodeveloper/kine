import { describe, expect, it } from "vitest";
import { GUIDE_HEADINGS, GUIDE_MAX_WORDS } from "./film-brief";
import { FilmUpdateGuidePayloadSchema, FilmUpdateGuideResultSchema } from "./commands/film";
import { FilmGuideResultSchema, FilmGuidePayloadSchema } from "./queries/film";
import { FilmWriteGuideOutputSchema } from "./llm/film-write-guide";

describe("film guide contracts (DL-97 (4))", () => {
  it("constants", () => {
    expect(GUIDE_HEADINGS).toHaveLength(6);
    expect(GUIDE_MAX_WORDS).toBe(800);
  });
  it("updateGuide", () => {
    expect(FilmUpdateGuidePayloadSchema.safeParse({ markdown: "# x" }).success).toBe(true);
    expect(FilmUpdateGuidePayloadSchema.safeParse({}).success).toBe(false);
    expect(FilmUpdateGuideResultSchema.safeParse({ rev: 2 }).success).toBe(true);
  });
  it("guide query", () => {
    expect(FilmGuidePayloadSchema.safeParse({}).success).toBe(true);
    expect(FilmGuideResultSchema.safeParse({ markdown: null, rev: null, source: null, state: null }).success).toBe(true);
    expect(FilmGuideResultSchema.safeParse({ markdown: "a", rev: 1, source: "llm", state: "ready" }).success).toBe(true);
    expect(FilmGuideResultSchema.safeParse({ markdown: "a", rev: 1, source: "x", state: "ready" }).success).toBe(false);
  });
  it("step output", () => {
    expect(FilmWriteGuideOutputSchema.safeParse({ markdown: "a" }).success).toBe(true);
    expect(FilmWriteGuideOutputSchema.safeParse({ markdown: " " }).success).toBe(false);
  });
});
