// Skill save validation (11 §4). Codes and messages are the spec's; the check order is the order of that table.
export const SKILL_ERRORS = {
  name_format: 'Name must be lowercase letters, digits and single hyphens, 1–64 chars',
  name_taken: 'A skill with this name already exists',
  description_length: 'Description must be 1–1024 characters',
  xml_tags: "Name and description can't contain XML tags",
  frontmatter_yaml: 'Frontmatter is not valid YAML',
  skill_md_missing: 'The folder has no SKILL.md',
  import_too_large: 'The folder is over 5 MB or 50 files',
  import_unsafe: 'The folder contains a link or a path outside it',
} as const;
export type SkillErrorCode = keyof typeof SKILL_ERRORS;

export const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const XML_TAG = /<\/?[A-Za-z][^>]*>/;
/** 5,000 tokens at chars/4 (SK-2). */
export const BODY_LONG_CHARS = 20_000;

export function validateSkillFields(p: { name: string; description: string }): SkillErrorCode | null {
  if (p.name.length < 1 || p.name.length > 64 || !NAME_RE.test(p.name)) return 'name_format';
  if (XML_TAG.test(p.name) || XML_TAG.test(p.description)) return 'xml_tags';
  const d = p.description.trim().length;
  if (d < 1 || p.description.length > 1024) return 'description_length';
  return null;
}

export function skillWarnings(instructions: string): 'body_long'[] {
  return instructions.length > BODY_LONG_CHARS ? ['body_long'] : [];
}
