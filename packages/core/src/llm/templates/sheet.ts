// Sheet prompt templates (Q-2-18; PRD :141-150; DL-20: plain templates, no skills, not an LLM step). Pure and
// deterministic: the same input gives the same text. The user may edit the result before generating (DL-20).
import type { SubjectFields, SubjectKind } from '@kine/schema';
import { designCardText } from '../../assets/design-card';

export interface SheetPromptInput {
  kind: SubjectKind;
  subject: { name: string; fields: SubjectFields };
  look: { description: string };
  /** The `styleBlockText` result, then the `styleLockText` line, or null when none applies (Q-2-15, DL-104). */
  style: string | null;
}

export function sheetPrompt({ kind, subject, look, style }: SheetPromptInput): string {
  const description = look.description.trim();
  const name = subject.name.trim();
  const parts: string[] = [];
  if (kind === 'character') {
    parts.push(
      `Character sheet of ${name}, an original fictional character who does not resemble any real person. One image, three views left to right: (1) full body from the front without the head, (2) full body from the back with the head, (3) headshot.`,
    );
    const card = designCardText(kind, name, subject.fields, { name: '', description });
    if (card !== '') parts.push(card);
    parts.push('Plain neutral background.');
  } else {
    parts.push(
      kind === 'prop'
        ? `Prop sheet of ${name}: one image showing the object from several angles: front, side, back, detail.`
        : `One wide establishing image of ${name}.`,
    );
    const card = designCardText(kind, name, subject.fields, { name: '', description });
    if (card !== '') parts.push(card);
  }
  if (style !== null && style.trim() !== '') parts.push(style.trim());
  return parts.join(' ');
}

/** Per-type output wording passed to Claude by `sheet.writePrompt` (S4-T03, W11, OPEN-1: four prop angles). */
export function sheetOutputSpec(kind: SubjectKind): string {
  if (kind === 'character') return 'One image, three views left to right: (1) full body from the front without the head, (2) full body from the back with the head, (3) headshot of the face.';
  if (kind === 'prop') return 'One image showing the object from four angles: front, side, back, detail.';
  return 'One wide establishing image of the location, 16:9.';
}
