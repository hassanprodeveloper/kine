// Folder slugs (10 §2).
export const MAX_SLUG = 40;
/** The full absolute path of a project folder must stay below this (Windows MAX_PATH margin, 10 §2). */
export const MAX_ABS_PATH = 200;

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

const trimDashes = (s: string): string => s.replace(/^-+|-+$/g, '');

/** ASCII lowercase `a-z0-9-`; NFKD + diacritics stripped; max 40; empty -> `untitled`; Windows reserved -> `-x`. */
export function slugify(input: string): string {
  const ascii = input
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  const s = trimDashes(trimDashes(ascii).slice(0, MAX_SLUG));
  if (s === '') return 'untitled';
  return RESERVED.test(s) ? `${s}-x` : s;
}

/** First free slug among `taken` (case-insensitive): `base`, `base-2`, `base-3`, … each within 40 chars. */
export function uniqueSlug(base: string, taken: Iterable<string>, maxLen = MAX_SLUG): string {
  const used = new Set<string>();
  for (const t of taken) used.add(t.toLowerCase());
  if (!used.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = `-${n}`;
    const candidate = trimDashes(base.slice(0, maxLen - suffix.length)) + suffix;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

/** Longest slug that keeps `<root>/<slug>` below {@link MAX_ABS_PATH}. */
export const slugRoom = (root: string): number =>
  MAX_ABS_PATH - 1 - (root.replace(/[\\/]+$/, '').length + 1);

/**
 * Shortens `slug` so `<root>/<slug>` stays below {@link MAX_ABS_PATH}. Returns `slug: ''` when the
 * projects root alone leaves no room (the caller must refuse to create the project).
 */
export function fitSlugToRoot(root: string, slug: string): { slug: string; shortened: boolean } {
  const room = slugRoom(root);
  if (slug.length <= room) return { slug, shortened: false };
  return { slug: trimDashes(slug.slice(0, Math.max(room, 0))), shortened: true };
}
