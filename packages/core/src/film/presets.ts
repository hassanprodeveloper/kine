// Film brief presets (DL-97, plan §6.2–§6.3): labels, default tones per type, `style_json` seeds per
// style and short guide fragments for the guide writer (S18). Ids live in `@kine/schema` `film-brief.ts`.
// Presets never name studios, artists or franchises: provider content filters reject protected names.
import type { FilmBrief, ProjectStyle } from '@kine/schema';

type FilmType = FilmBrief['type'];
type VisualStyle = FilmBrief['style'];
type Tone = FilmBrief['tone'][number];

export interface TypePreset {
  label: string;
  /** Tones the brief form pre-selects for this type. */
  defaultTone: readonly Tone[];
  /** Guide default for this type (pacing, framing, light). */
  guide: string;
}

export interface StylePreset {
  label: string;
  /** Seeds `project.style_json`: lens, lighting, palette, filmLook. */
  seed: { lens: string; lighting: string; palette: string; filmLook: string };
  /** Guide rule for this style, in concrete prompt words. */
  guide: string;
}

export const FILM_TYPE_PRESETS: Record<FilmType, TypePreset> = {
  drama: { label: 'Drama', defaultTone: ['warm'], guide: 'grounded emotion, character-driven, measured pacing' },
  romance: { label: 'Romance', defaultTone: ['warm', 'hopeful'], guide: 'warmth, intimacy, close framing, soft pacing' },
  comedy: { label: 'Comedy', defaultTone: ['playful'], guide: 'timing, clear staging, bright tone' },
  action_thriller: { label: 'Action / Thriller', defaultTone: ['tense'], guide: 'kinetic camera, tension, fast cutting' },
  horror: { label: 'Horror', defaultTone: ['dark', 'tense'], guide: 'dread, negative space, low-key light' },
  scifi_fantasy: { label: 'Sci-fi / Fantasy', defaultTone: ['epic'], guide: 'world rules, scale, consistent invented details' },
  mystery_crime: { label: 'Mystery / Crime', defaultTone: ['tense', 'dark'], guide: 'reveals, shadows, restrained palette' },
  documentary: { label: 'Documentary', defaultTone: ['calm'], guide: 'observational, natural light, interviews and b-roll' },
  commercial_ad: { label: 'Commercial / Ad', defaultTone: ['hopeful'], guide: 'product hero shots, clean frames, brand clarity, short beats' },
  music_video: { label: 'Music video', defaultTone: ['quirky'], guide: 'rhythm-driven cuts, performance and mood imagery' },
  other: { label: 'Other (describe)', defaultTone: [], guide: "the user's own description of the film type" },
};

export const VISUAL_STYLE_PRESETS: Record<VisualStyle, StylePreset> = {
  cinematic_realism: {
    label: 'Cinematic realism',
    seed: { lens: '35–50 mm', lighting: 'motivated naturalistic light', palette: 'true-to-life palette', filmLook: 'photoreal live-action' },
    guide: 'photoreal live-action, 35–50 mm framing, motivated naturalistic light, true-to-life colour',
  },
  documentary_natural: {
    label: 'Documentary / natural',
    seed: { lens: 'handheld', lighting: 'available light', palette: 'muted natural colour', filmLook: 'documentary' },
    guide: 'handheld camera, available light, muted natural colour',
  },
  animation_3d: {
    label: '3D animation',
    seed: { lens: 'virtual camera', lighting: 'soft global illumination', palette: 'saturated palette', filmLook: 'stylized CG characters' },
    guide: 'stylized CG characters, soft global illumination, saturated palette, no photoreal skin detail',
  },
  anime: {
    label: 'Anime',
    seed: { lens: 'flat cel framing', lighting: 'painted lighting', palette: 'painted backgrounds', filmLook: '2D cel shading, clean line art' },
    guide: '2D cel shading, clean line art, painted backgrounds, no photoreal rendering',
  },
  cartoon_2d: {
    label: '2D cartoon',
    seed: { lens: 'flat framing', lighting: 'flat light', palette: 'flat colour', filmLook: 'bold outlines, exaggerated expressions' },
    guide: 'flat colour, bold outlines, exaggerated expressions',
  },
  stop_motion: {
    label: 'Stop-motion / clay',
    seed: { lens: 'macro miniature lens', lighting: 'small practical studio lights', palette: 'handmade textures', filmLook: 'miniature sets, slight frame stutter' },
    guide: 'handmade textures, miniature sets, slight frame stutter',
  },
  illustrated: {
    label: 'Illustrated / painterly',
    seed: { lens: 'storybook framing', lighting: 'soft painted light', palette: 'watercolor or gouache palette', filmLook: 'painterly textures' },
    guide: 'watercolor or gouache textures, storybook framing',
  },
  noir: {
    label: 'Film noir',
    seed: { lens: '35 mm', lighting: 'hard key light, deep shadows', palette: 'black and white', filmLook: 'high-contrast monochrome' },
    guide: 'black and white, hard key light, deep shadows',
  },
  vintage_film: {
    label: 'Vintage film',
    seed: { lens: 'vintage prime lens', lighting: 'practical light', palette: 'faded colour', filmLook: '16 mm grain, gate weave' },
    guide: '16 mm grain, faded colour, gate weave',
  },
  graphic_novel: {
    label: 'Comic / graphic novel',
    seed: { lens: 'panel compositions', lighting: 'inked shadows', palette: 'limited ink palette', filmLook: 'inked outlines, halftone' },
    guide: 'inked outlines, halftone, bold panel compositions',
  },
  custom: {
    label: 'Custom (describe)',
    seed: { lens: '', lighting: '', palette: '', filmLook: '' },
    guide: "the user's own description of the look",
  },
};

/** The `project.style_json` a brief seeds (DL-15 keeps the per-scene override working on top). */
export function styleSeedFor(brief: Pick<FilmBrief, 'style' | 'styleCustom'>): ProjectStyle {
  const { seed } = VISUAL_STYLE_PRESETS[brief.style];
  if (brief.style === 'custom') return { freeText: brief.styleCustom ?? null };
  return { ...seed, freeText: brief.styleCustom ?? null };
}

/** DL-98 (3) extend: what a companion sheet adds beside the main sheet. `sheet.revise` mode `extend` expands an id into its text. */
export const SHEET_EXTEND_PRESETS = {
  expressions: 'Extend this sheet with a grid of facial expressions of the same subject: neutral, happy, sad, angry, surprised, worried. Same face, hair, outfit and lighting as the main sheet.',
  poses: 'Extend this sheet with a set of full-body poses of the same subject: standing, walking, sitting, reaching, running. Same design, outfit and proportions as the main sheet.',
  turnaround: 'Extend this sheet with a turnaround of the same subject: front, three-quarter, side, back, in a neutral pose. Same design, outfit and proportions as the main sheet.',
  detail: 'Extend this sheet with a detail panel: close-ups of the face, hands, props, fabric and any marks that must stay consistent. Same design as the main sheet.',
} as const;
export type SheetExtendPreset = keyof typeof SHEET_EXTEND_PRESETS;

/** A preset id expands to its text; any other instruction is the user's own and is appended to the first preset-free text as written. */
export function extendInstruction(instruction: string): string {
  return Object.prototype.hasOwnProperty.call(SHEET_EXTEND_PRESETS, instruction) ? SHEET_EXTEND_PRESETS[instruction as SheetExtendPreset] : instruction;
}
