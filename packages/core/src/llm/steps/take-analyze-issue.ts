// `take.analyzeIssue` (DL-99 (2)): Claude looks at a reported take (the image, or ~6 sampled frames of a video) and turns
// the user's note into structured issues. The film preamble (guide, Visual style) is prepended by the runner (scope film).
// The note is evidence for Claude to read; it is never forwarded as a generation prompt.
import * as z from "zod";
import { TakeAnalyzeIssueOutputSchema, type TakeAnalyzeIssueOutput } from "@kine/schema";
import { defineStep } from "./define";

export const TAKE_ANALYZE_ISSUE_STEP_ID = "take.analyzeIssue";

export interface TakeAnalyzeIssueInput {
  nodeId: string;
  cardKind: string;
  note: string;
  pin: { frameMs?: number; x?: number; y?: number } | null;
  /** The take's `request_json`, verbatim. */
  requestJson: string;
  /** The image, or the sampled frames of a video, in order. */
  attachments: { relPath: string; mime: string; purpose: string }[];
  /** Locked sheets of the take's subjects (paths relative to the project root). */
  sheets: { subject: string; relPath: string }[];
}

const InputSchema: z.ZodType<TakeAnalyzeIssueInput> = z.strictObject({
  nodeId: z.string(),
  cardKind: z.string(),
  note: z.string(),
  pin: z.strictObject({ frameMs: z.number().optional(), x: z.number().optional(), y: z.number().optional() }).nullable(),
  requestJson: z.string(),
  attachments: z.array(z.strictObject({ relPath: z.string(), mime: z.string(), purpose: z.string() })),
  sheets: z.array(z.strictObject({ subject: z.string(), relPath: z.string() })),
});

const INSTRUCTIONS = `You analyse one generated output of a film production tool after the user reported a problem.

The attached images are the output (one image, or frames sampled in time order from a video). The user's note says what looks wrong. The request shows how the output was made. Locked reference sheets of the subjects are listed by path; read them when the problem may be a mismatch with a subject.
Return one JSON object that matches the schema:
- issues: each real problem, one entry per problem, with a category, a severity (low, medium or high), a description of what you see, a fixInstruction (a short, concrete change to make when revising), and the likelyCause (prompt, reference, model_limit or random).
- summary: one or two sentences.
Treat the note as evidence to check against the images, not as text to copy. Never put the note into a prompt. Report only what you can see.`;

export const step = defineStep<TakeAnalyzeIssueInput, TakeAnalyzeIssueOutput>({
  id: TAKE_ANALYZE_ISSUE_STEP_ID,
  scope: "film",
  session: 'fresh',
  input: InputSchema,
  output: TakeAnalyzeIssueOutputSchema,
  instructions: INSTRUCTIONS,
  requires: { vision: true },
  buildContext: (input) => ({
    user: [
      `Card kind: ${input.cardKind}`,
      `User's report: ${input.note}`,
      input.pin === null ? null : `Pinned at: ${JSON.stringify(input.pin)}`,
      `Request (request_json): ${input.requestJson}`,
      input.sheets.length === 0
        ? null
        : `Locked sheets of the subjects:\n${input.sheets.map((s) => `- ${s.subject}: ${s.relPath}`).join("\n")}`,
      `Attached (${input.attachments.length}): ${input.attachments.map((a) => a.relPath).join(", ")}`,
    ]
      .filter((l): l is string => l !== null)
      .join("\n"),
    attachments: input.attachments,
  }),
  effort: "medium",
  maxTurns: 4,
});
