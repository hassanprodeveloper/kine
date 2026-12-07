// The project style block (DL-15, PRD :157-160) and its single prompt-injection function (Q-2-15, Q-2-23).
// Sheet prompts (2.06) and shot prompts (3.01) both call `styleBlockText`; nothing else formats the block.
import { ProjectStyleSchema, type StyleLock } from '@kine/schema';

/** The five fields of `project.style_json` / `scene.style_override_json` (02 §3). */
export interface StyleBlock {
  lens?: string | null | undefined;
  lighting?: string | null | undefined;
  palette?: string | null | undefined;
  filmLook?: string | null | undefined;
  freeText?: string | null | undefined;
}

export const STYLE_FIELDS = ['lens', 'lighting', 'palette', 'filmLook', 'freeText'] as const;
const LABELS = { lens: 'lens', lighting: 'lighting', palette: 'palette', filmLook: 'film look' } as const;

const text = (v: string | null | undefined): string => (typeof v === 'string' ? v.trim() : '');

/** Trimmed non-blank fields only, in field order: the shape that is stored. */
export function normalizeStyle(style: StyleBlock): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of STYLE_FIELDS) {
    const v = text(style[k]);
    if (v !== '') out[k] = v;
  }
  return out;
}

/** Reads a stored JSON object as a block, ignoring unknown keys. */
export function parseStyleBlock(raw: unknown): StyleBlock | null {
  const r = ProjectStyleSchema.safeParse(raw);
  return r.success ? r.data : null;
}

/**
 * `Style: lens <lens>; lighting <lighting>; palette <palette>; film look <filmLook>. <freeText>` with empty parts
 * omitted; null when nothing is set. A scene override with at least one field replaces the project style (Q-2-2,
 * `05-provider-layer.md:284`); an empty override is no override.
 */
export function styleBlockText(project: StyleBlock | null, sceneOverride: StyleBlock | null): string | null {
  const override = sceneOverride === null ? {} : normalizeStyle(sceneOverride);
  const block = Object.keys(override).length > 0 ? override : project === null ? {} : normalizeStyle(project);
  const fields = (['lens', 'lighting', 'palette', 'filmLook'] as const)
    .filter((k) => block[k] !== undefined)
    .map((k) => `${LABELS[k]} ${block[k]}`);
  const free = block['freeText'];
  if (fields.length === 0) return free === undefined ? null : `Style: ${free}`;
  return free === undefined ? `Style: ${fields.join('; ')}.` : `Style: ${fields.join('; ')}. ${free}`;
}

const AXIS_LABELS = [['lens', 'lens'], ['light', 'light'], ['palette', 'palette'], ['filmLook', 'film look'], ['texture', 'texture'], ['pace', 'pace']] as const;

/** `Style lock: <label> <words>; ….` over the non-blank axes, or null (no lock or all axes blank). */
export function styleLockText(lock: StyleLock | null): string | null {
  if (lock === null) return null;
  const axes = AXIS_LABELS.filter(([k]) => lock.axes[k].trim() !== '').map(([k, label]) => `${label} ${lock.axes[k].trim()}`);
  return axes.length === 0 ? null : `Style lock: ${axes.join('; ')}.`;
}
