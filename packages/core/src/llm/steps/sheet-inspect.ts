// `sheet.inspect` (DL-98 (2)): Claude looks at one sheet take and lists issues and suggestions. The film preamble (guide,
// Visual style) is prepended by the runner (scope film). Nothing is persisted here; the command returns the result.
import * as z from "zod";
import {
  SheetInspectOutputSchema,
  type SheetInspectOutput,
  type SubjectKind,
} from "@kine/schema";
import { defineStep } from "./define";

export const SHEET_INSPECT_STEP_ID = "sheet.inspect";

export interface SheetInspectInput {
  nodeId: string;
  kind: SubjectKind;
  subjectName: string;
  lookName: string;
  description: string;
  sheet: { relPath: string; mime: string };
}

const InputSchema: z.ZodType<SheetInspectInput> = z.strictObject({
  nodeId: z.string(),
  kind: z.enum(["character", "location", "prop"]),
  subjectName: z.string(),
  lookName: z.string(),
  description: z.string(),
  sheet: z.strictObject({ relPath: z.string(), mime: z.string() }),
});

const INSTRUCTIONS = `You inspect one reference sheet of a film production tool.

The first attached image is the sheet. Compare it with the look description and with the Film guide's Visual style the user message carries. Return one JSON object that matches the schema:
- issues: every real problem you see. Each has a category, a severity (low, medium or high), a short note, and optionally the region of the sheet it is in. Return an empty list when the sheet is sound.
- suggestions: short, concrete changes that would improve the sheet.
Report only what you can see in the image. Do not invent problems.`;

export const step = defineStep<SheetInspectInput, SheetInspectOutput>({
  id: SHEET_INSPECT_STEP_ID,
  scope: "film",
  session: 'fresh',
  input: InputSchema,
  output: SheetInspectOutputSchema,
  instructions: INSTRUCTIONS,
  requires: { vision: true },
  buildContext: (input) => ({
    user: [
      `Sheet image (attached): ${input.sheet.relPath}`,
      `Subject: ${input.subjectName} (${input.kind})`,
      `Look: ${input.lookName}`,
      input.description.trim() === ""
        ? null
        : `Look description: ${input.description.trim()}`,
    ]
      .filter((l): l is string => l !== null)
      .join("\n"),
    attachments: [
      {
        relPath: input.sheet.relPath,
        mime: input.sheet.mime,
        purpose: "the sheet to inspect",
      },
    ],
  }),
  effort: "medium",
  maxTurns: 4,
});
