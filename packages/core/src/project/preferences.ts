// Common director inputs (V3-T01, DL-111 (3)): the fields every film is asked once, their defaults (Q-V3-2),
// resolution of stored values, validation of given values and the "# Film preferences" preamble block.
import { ASPECT_RATIOS, type DirectorProfile, type ProjectPreferences, type PreferenceValue } from '@kine/schema';
import { kineError } from '../errors';

export type InputType = 'number' | 'text' | 'choice' | 'boolean' | 'list';

export interface PreferenceInput {
  key: string;
  label: string;
  type: InputType;
  /** Allowed values for `choice`. */
  options?: readonly string[];
  default: unknown;
  /** Why the director needs it (shown beside the field). */
  why: string;
}

export const PREFERENCES_HEADING = '# Film preferences';

export const COMMON_INPUTS: readonly PreferenceInput[] = [
  { key: 'lengthSec', label: 'Length (seconds)', type: 'number', default: null, why: 'Sets how much story the film can hold.' },
  { key: 'aspectRatio', label: 'Format', type: 'choice', options: ASPECT_RATIOS, default: '16:9', why: 'Frames are composed for this shape.' },
  { key: 'language', label: 'Language', type: 'text', default: 'English', why: 'Dialogue and on-screen text use it.' },
  { key: 'voice', label: 'Voice', type: 'text', default: null, why: 'How the narrator or speakers should sound.' },
  { key: 'subtitles', label: 'Subtitles', type: 'boolean', default: false, why: 'Whether the export burns in or ships captions.' },
  { key: 'mustHaveShots', label: 'Must-have shots', type: 'list', default: [], why: 'Shots the film cannot go without.' },
  { key: 'brandRules', label: 'Brand rules', type: 'list', default: [], why: 'Colors, logos or wording to respect.' },
];

/** Common inputs plus the profile's: `lengthSec` and `aspectRatio` default to the profile's, its own inputs follow (V3-T08). */
export function inputsFor(profile: DirectorProfile): PreferenceInput[] {
  const common = COMMON_INPUTS.map((i) =>
    i.key === 'lengthSec' ? { ...i, default: profile.defaultLengthSec } : i.key === 'aspectRatio' ? { ...i, default: profile.defaultAspectRatio } : i,
  );
  const extra = profile.inputs.map((i) => ({ key: i.key, label: i.label, type: i.type, default: i.default ?? null, why: i.why, ...(i.options === undefined ? {} : { options: i.options }) }));
  return [...common, ...extra];
}

export interface ResolvedField {
  key: string;
  label: string;
  type: InputType;
  why: string;
  value: unknown;
  source: PreferenceValue['source'];
}

function typeOk(input: PreferenceInput, v: unknown): boolean {
  if (v === null) return input.type !== 'choice' ? true : false;
  switch (input.type) {
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) && v > 0;
    case 'text':
      return typeof v === 'string';
    case 'boolean':
      return typeof v === 'boolean';
    case 'choice':
      return typeof v === 'string' && (input.options ?? []).includes(v);
    case 'list':
      return Array.isArray(v) && v.every((x) => typeof x === 'string');
  }
}

/** Refuses an unknown key or a value of the wrong type, naming the field. */
export function validateGiven(given: Record<string, unknown>, inputs: readonly PreferenceInput[], at = 0): void {
  for (const [key, value] of Object.entries(given)) {
    const input = inputs.find((i) => i.key === key);
    if (input === undefined) throw kineError('invalid_request', `Unknown preference field: ${key}`, { at });
    if (!typeOk(input, value)) throw kineError('invalid_request', `Wrong value type for preference field: ${key}`, { at });
  }
}

/** Every input gets a value: given ones `user`, the rest their default (aspect: the brief's) with source `default`. */
export function withDefaults(given: Record<string, unknown>, inputs: readonly PreferenceInput[], briefAspect?: string): Record<string, PreferenceValue> {
  const out: Record<string, PreferenceValue> = {};
  for (const i of inputs) {
    if (Object.hasOwn(given, i.key)) out[i.key] = { value: given[i.key], source: 'user' };
    else out[i.key] = { value: i.key === 'aspectRatio' && briefAspect !== undefined ? briefAspect : i.default, source: 'default' };
  }
  return out;
}

/** Stored values over defaults, in input order; a field never stored shows its default. */
export function resolvePreferences(stored: ProjectPreferences, inputs: readonly PreferenceInput[], briefAspect?: string): ResolvedField[] {
  const defaults = withDefaults({}, inputs, briefAspect);
  const own = inputs.map((i) => {
    const v = stored.fields[i.key] ?? defaults[i.key]!;
    return { key: i.key, label: i.label, type: i.type, why: i.why, value: v.value, source: v.source };
  });
  // Fields of an input the current profile lacks (kept after a type switch) stay listed under their old key.
  const kept = Object.entries(stored.fields)
    .filter(([k]) => !inputs.some((i) => i.key === k))
    .map(([k, v]): ResolvedField => ({ key: k, label: k, type: kindOf(v.value), why: '', value: v.value, source: v.source }));
  return [...own, ...kept];
}

function kindOf(v: unknown): InputType {
  return typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : Array.isArray(v) ? 'list' : 'text';
}

function show(v: unknown): string {
  if (v === null || v === undefined) return 'not set';
  if (Array.isArray(v)) return v.length === 0 ? 'none' : v.join('; ');
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  return String(v);
}

/** The preamble block: the video type label (when given), each field as `label: value`, custom fields last. */
export function preferencesBlock(fields: readonly ResolvedField[], custom: ProjectPreferences['custom'] = [], typeLabel?: string): string {
  const lines = [...(typeLabel === undefined ? [] : [`Video type: ${typeLabel}`]), ...fields.map((f) => `${f.label}: ${show(f.value)}`), ...custom.map((c) => `${c.label}: ${show(c.value.value)}`)];
  return `${PREFERENCES_HEADING}\n\n${lines.map((l) => `- ${l}`).join('\n')}`;
}
