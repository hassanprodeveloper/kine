import { describe, expect, it } from "vitest";
import type { Treatment } from "@kine/schema";
import { treatmentSummary } from "./summary";

const st = (name: string) => ({ name, outline: "o", reason: "r" });
const make = (
  beats: Treatment["beats"],
  arc = { setup: "S", turn: "T", ending: "E" },
): Treatment => ({
  structures: [st("a"), st("Three acts"), st("c")],
  chosenIndex: 1,
  chosenReason: "c",
  logline: "A door is found.",
  subject: "s",
  goal: "g",
  openingQuestion: "q",
  arc,
  endingAnswer: "e",
  benchmark: null,
  shotList: [],
  beats,
});

describe("treatmentSummary", () => {
  it("lists logline, chosen structure, arc and beats in order", () => {
    const s = treatmentSummary(
      make([
        { kind: "hook", atSec: 0, text: "open" },
        { kind: "ending", atSec: 9, text: "end" },
      ]),
    );
    expect(s).toBe(
      "Logline: A door is found.\nStructure: Three acts\nArc: S / T / E\nhook @ 0s: open\nending @ 9s: end",
    );
  });
  it("stays within 2,000 characters for a 40-beat treatment, cuts on a line with (cut), and is deterministic", () => {
    const t = make(
      Array.from({ length: 40 }, (_, i) => ({
        kind: "other" as const,
        atSec: i,
        text: "b".repeat(300),
      })),
      {
        setup: "S".repeat(400),
        turn: "T".repeat(400),
        ending: "E".repeat(400),
      },
    );
    const s = treatmentSummary(t);
    expect(s.length).toBeLessThanOrEqual(2000);
    expect(s.endsWith("\n(cut)")).toBe(true);
    expect(treatmentSummary(t)).toBe(s);
  });
});
