// `sheet.writePrompt` (08 §7, S4-T03, W11/W12): Claude writes the sheet prompt of one variant from its name, description,
// reference images and skills. The subject's locked variants are attached automatically. Nothing is persisted: the
// prompt goes back to the dialog, the user may edit it, and `sheet.generate` sends it (node-first, in its own command).
import { SheetWritePromptInputSchema, SheetWritePromptOutputSchema, type ModelManifest, type SheetWritePromptInput, type SheetWritePromptOutput, type SubjectKind } from '@kine/schema';
import { defineStep } from './define';

export const SHEET_WRITE_PROMPT_STEP_ID = 'sheet.writePrompt';

const INSTRUCTIONS = `You write the image-generation prompt for one reference sheet of a film production tool.

Read the request the user sends and return one JSON object that matches the schema:
- prompt: the full prompt text for the image model. It follows the output layout the user states, describes the subject from the name and the description, and keeps the look of the reference images and of the locked variants (attached images) the user lists. Use the listed skills as guidance. Describe an original fictional subject; never name a real person. Plain text only. When the request has a Style line, include its words verbatim in the prompt.

When the request says "Mode: revise", the first attached image is the current sheet (the primary reference). Write a delta prompt: keep identity, layout and outfit; change only the listed points (the instruction and the listed issues). Name nothing else to change.`;

/** `16:9` for a location when the model manifest has a `size` param (an exact width x height is allowed); else null. */
export const sheetAspectRatio = (kind: SubjectKind, manifest: ModelManifest | undefined): string | null =>
  kind === 'location' && manifest?.params.some((p) => p.key === 'size') === true ? '16:9' : null;

export const step = defineStep<SheetWritePromptInput, SheetWritePromptOutput>({
  id: SHEET_WRITE_PROMPT_STEP_ID,
  scope: 'film',
  input: SheetWritePromptInputSchema,
  output: SheetWritePromptOutputSchema,
  instructions: INSTRUCTIONS,
  requires: { vision: true },
  buildContext: (input) => {
    const revise = input.mode === 'revise' && input.primary !== undefined;
    const lines = [
      revise ? 'Mode: revise (keep identity, layout and outfit; change only the listed points)' : null,
      revise ? `Primary reference (attached first): ${input.primary!.relPath}` : null,
      revise && input.instruction !== undefined && input.instruction.trim() !== '' ? `Instruction: ${input.instruction.trim()}` : null,
      revise && input.issueIds !== undefined && input.issueIds.length > 0 ? `Selected inspect issues: ${input.issueIds.join(', ')}` : null,
      `Subject: ${input.subjectName} (${input.kind})`,
      `Variant name: ${input.name}`,
      input.description.trim() === '' ? null : `Description: ${input.description.trim()}`,
      input.designCard.trim() === '' ? null : `Design card: ${input.designCard.trim()}`,
      input.style === null ? null : `Style (use these words verbatim): ${input.style}`,
      `Output layout: ${input.outputSpec}`,
      input.aspectRatio === null ? null : `Aspect ratio: ${input.aspectRatio}`,
      input.references.length === 0 ? null : `Reference images: ${input.references.map((r) => r.relPath).join(', ')}`,
      input.lockedVariants.length === 0 ? null : `Locked variants (keep them consistent): ${input.lockedVariants.map((v) => `${v.name} (${v.relPath})`).join(', ')}`,
      input.skillIds.length === 0 ? null : `Skills: ${input.skillIds.join(', ')}`,
    ];
    return {
      user: lines.filter((l): l is string => l !== null).join('\n'),
      attachments: [
        ...(revise ? [{ relPath: input.primary!.relPath, mime: input.primary!.mime, purpose: 'primary reference: the sheet to revise' }] : []),
        ...input.lockedVariants.map((v) => ({ relPath: v.relPath, mime: v.mime, purpose: `locked variant ${v.name}` })),
        ...input.references.map((r) => ({ relPath: r.relPath, mime: r.mime, purpose: 'reference image' })),
      ],
    };
  },
  effort: 'medium',
  maxTurns: 3,
});
