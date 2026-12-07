// Treatment summary for director-step contexts (V5-T15, Q-V5-9, DL-121): logline, chosen structure, arc and beats, at most 2,000 characters.
import type { Treatment } from "@kine/schema";
import { readTreatment } from "./store";

export const TREATMENT_SUMMARY_MAX_CHARS = 2000;
const CUT = "(cut)";

/** The treatment as plain text; beats in order, cut on a line boundary with "(cut)" when over the cap. Deterministic. */
export function treatmentSummary(treatment: Treatment): string {
  const lines = [
    `Logline: ${treatment.logline}`,
    `Structure: ${treatment.structures[treatment.chosenIndex]?.name ?? ""}`,
    `Arc: ${treatment.arc.setup} / ${treatment.arc.turn} / ${treatment.arc.ending}`,
    ...treatment.beats.map((b) => `${b.kind} @ ${b.atSec}s: ${b.text}`),
  ];
  const full = lines.join("\n");
  if (full.length <= TREATMENT_SUMMARY_MAX_CHARS) return full;
  const kept: string[] = [];
  let len = CUT.length;
  for (const line of lines) {
    if (len + line.length + 1 > TREATMENT_SUMMARY_MAX_CHARS) break;
    kept.push(line);
    len += line.length + 1;
  }
  return [...kept, CUT].join("\n").slice(0, TREATMENT_SUMMARY_MAX_CHARS);
}

/** The summary of the project's stored treatment, or undefined when there is none. */
export function storedTreatmentSummary(root: string): string | undefined {
  const file = readTreatment(root);
  return file === null ? undefined : treatmentSummary(file.treatment);
}
