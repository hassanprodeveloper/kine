// Template film guide (DL-97 (4), plan §6.5): pure and deterministic, built from the brief and the preset fragments.
// No Claude. Six fixed `##` sections in order; at most 800 words.
import type { FilmBrief } from '@kine/schema';
import { FILM_TYPE_PRESETS, VISUAL_STYLE_PRESETS } from './presets';

export const GUIDE_HEADINGS = ['Film', 'Visual style', 'Writing scripts', 'Prompting characters', 'Prompting scenes and shots', 'Do not'] as const;
export const GUIDE_MAX_WORDS = 800;

export function templateGuide(name: string, brief: FilmBrief): string {
  const type = FILM_TYPE_PRESETS[brief.type];
  const style = VISUAL_STYLE_PRESETS[brief.style];
  const typeText = brief.type === 'other' ? (brief.typeOther ?? type.label) : type.label;
  const styleText = brief.style === 'custom' ? (brief.styleCustom ?? style.label) : style.label;
  const styleRule = brief.style === 'custom' ? (brief.styleCustom ?? style.guide) : style.guide;
  const tones = brief.tone.length > 0 ? brief.tone.join(', ') : 'unspecified';
  const typeGuide = brief.type === 'other' ? (brief.typeOther ?? type.guide) : type.guide;
  const lines = [
    `# Film guide: ${name}`,
    '',
    '## Film',
    '',
    ...(brief.description !== undefined && brief.description.trim() !== '' ? [brief.description.trim(), ''] : []),
    `- Type: ${typeText}`,
    `- Tone: ${tones}`,
    `- Aspect ratio: ${brief.aspectRatio}`,
    `- Target length: ${brief.length}`,
    '',
    '## Visual style',
    '',
    `Style: ${styleText}.`,
    `Rule: ${styleRule}.`,
    ...(brief.style !== 'custom' && brief.styleCustom !== undefined && brief.styleCustom.trim() !== '' ? [`Also: ${brief.styleCustom.trim()}.`] : []),
    `Frame every shot for ${brief.aspectRatio}.`,
    '',
    '## Writing scripts',
    '',
    `Write for a ${brief.length} ${typeText.toLowerCase()} with a ${tones} tone: ${typeGuide}.`,
    'Keep scenes short and visual; describe what the camera sees, not inner thoughts.',
    '',
    '## Prompting characters',
    '',
    'Describe each character the same way every time: age, build, face, hair, outfit.',
    `Keep their look inside the film's style: ${styleRule}.`,
    '',
    '## Prompting scenes and shots',
    '',
    `State the visual style in every prompt in these words: ${styleRule}.`,
    `Name the camera, the light and the action in one clear sentence each. Match the ${tones} tone and ${typeGuide}.`,
    '',
    '## Do not',
    '',
    '- Do not switch visual style between shots or scenes.',
    '- Do not name studios, artists, franchises or real people.',
    '- Do not add text, logos or watermarks to the picture.',
    '',
  ];
  return lines.join('\n');
}

export const wordCount = (s: string): number => s.split(/\s+/).filter((w) => w !== '').length;
