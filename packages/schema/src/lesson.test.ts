import { describe, expect, it } from "vitest";
import { commandSchemas } from "./commands/map";
import { querySchemas } from "./queries/map";
import { LessonSchema, LESSON_STATUSES } from "./entities";
import { LessonProposeOutputSchema } from "./llm/lesson-propose";
import "./index";

const ID = "01HZX0000000000000000000AA";
const words = (n: number) => Array.from({ length: n }, () => "w").join(" ");
const row = {
  id: "l1", take_id: null, text: "Keep the coat red.", status: "proposed", category: "outfit_or_prop_drift",
  scope_kind: "subject", scope_id: "s1", model_id: null, card_kind: null,
  evidence_count: 2, applied_count: 0, regress_count: 0, created_at: 1, updated_at: 1, last_applied_at: null,
};

describe("lesson contracts (DL-100)", () => {
  it("status adds retired", () => expect(LESSON_STATUSES).toContain("retired"));
  it("row accepts DL-100 fields", () => expect(LessonSchema.safeParse(row).success).toBe(true));
  it("row refuses an unknown scope kind and a 26-word text", () => {
    expect(LessonSchema.safeParse({ ...row, scope_kind: "project" }).success).toBe(false);
    expect(LessonSchema.safeParse({ ...row, text: words(26) }).success).toBe(false);
    expect(LessonSchema.safeParse({ ...row, text: words(25) }).success).toBe(true);
  });
  it("lesson.update refuses 26 words", () => {
    const s = commandSchemas["lesson.update"]!.payload;
    expect(s.safeParse({ lessonId: ID, text: words(25) }).success).toBe(true);
    expect(s.safeParse({ lessonId: ID, text: words(26) }).success).toBe(false);
    expect(s.safeParse({ lessonId: ID, text: "  " }).success).toBe(false);
  });
  it("other commands", () => {
    expect(commandSchemas["lesson.approve"]!.payload.safeParse({ lessonId: ID }).success).toBe(true);
    expect(commandSchemas["lesson.dismiss"]!.payload.safeParse({ lessonId: ID }).success).toBe(true);
    expect(commandSchemas["lesson.setEnabled"]!.payload.safeParse({ lessonId: ID, enabled: false }).success).toBe(true);
    expect(commandSchemas["lesson.setEnabled"]!.payload.safeParse({ lessonId: ID }).success).toBe(false);
    expect(commandSchemas["issue.remember"]!.payload.safeParse({ issueId: ID }).success).toBe(true);
  });
  it("lessons.list takes an optional status", () => {
    const s = querySchemas["lessons.list"]!.payload;
    expect(s.safeParse({}).success).toBe(true);
    expect(s.safeParse({ status: "retired" }).success).toBe(true);
    expect(s.safeParse({ status: "nope" }).success).toBe(false);
  });
  it("lesson.propose output", () => {
    expect(LessonProposeOutputSchema.safeParse({ lesson: null }).success).toBe(true);
    expect(LessonProposeOutputSchema.safeParse({ lessonId: ID, lesson: "Keep the coat red." }).success).toBe(true);
    expect(LessonProposeOutputSchema.safeParse({ lesson: words(26) }).success).toBe(false);
  });
});
