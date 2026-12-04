// The one prompt writer for an asset's design card (V4-T01, DL-V4-T09). Every prompt about a character, prop or location
// is built from its fields by this function. Pure and deterministic; empty fields are skipped.
import { DESIGN_FIELDS, DESIGN_FIELD_LABELS, type SubjectFields, type SubjectKind } from '@kine/schema';

/** Character extraction keys kept as before, after the design keys, with their prompt wording (Q-2-18). */
const CHARACTER_EXTRACTION = [
  ['role', 'role'],
  ['ageRange', 'age range'],
  ['look', 'look'],
  ['personality', 'personality'],
] as const;

const sentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`);
const valueOf = (fields: SubjectFields, key: string): string => fields[key]?.value?.trim() ?? '';

/** With a `variantKind` and a look name, a first line `Variant: <kind> — <name>` (DL-V4-T09). Description part of a prompt: look description, design fields in `DESIGN_FIELDS` order, then (characters) the extraction keys. '' when all are empty. */
export function designCardText(kind: SubjectKind, _name: string, fields: SubjectFields, look: { name: string; description: string; variantKind?: string | null }): string {
  const details: string[] = [];
  const description = look.description.trim();
  if (description !== '') details.push(description);
  for (const key of DESIGN_FIELDS[kind]) {
    const v = valueOf(fields, key);
    if (v !== '') details.push(`${DESIGN_FIELD_LABELS[key].toLowerCase()} ${v}`);
  }
  if (kind === 'character') {
    for (const [key, label] of CHARACTER_EXTRACTION) {
      const v = valueOf(fields, key);
      if (v !== '') details.push(`${label} ${v}`);
    }
  }
  const text = details.length === 0 ? '' : sentence(details.join('; '));
  const variant = look.variantKind != null && look.name.trim() !== '' ? `Variant: ${look.variantKind} — ${look.name.trim()}` : '';
  return variant === '' ? text : text === '' ? variant : `${variant}\n${text}`;
}
