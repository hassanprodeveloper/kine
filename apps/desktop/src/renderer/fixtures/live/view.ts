// Opening view of a live-seeded fixture screen (PLAN.final §3 rule 7, S2-T10e): read from the committed
// `tests/visual/regions/<screen>.view.txt` that `measure-regions.mjs` writes from the reference DOM, never typed here.
const FILES = import.meta.glob('../../../../tests/visual/regions/*.view.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

/** Opening view of a screen that has no view file (the pan every live fixture used before S2-T10e). */
export const FALLBACK_VIEW = { x: 60, y: 80 } as const;

/** Parses a view file: the `view <x> <y>` line; null when it has none. */
export function parseView(text: string): { x: number; y: number } | null {
  for (const line of text.split('\n')) {
    const [key, x, y] = line.trim().split(/\s+/);
    if (key === 'view' && x !== undefined && y !== undefined && Number.isFinite(Number(x)) && Number.isFinite(Number(y))) return { x: Number(x), y: Number(y) };
  }
  return null;
}

/** The opening view for a fixture name: its view file's `view`, or `60,80` when the screen has no file. */
export function openingViewFor(name: string, files: Record<string, string> = FILES): { x: number; y: number } {
  const hit = Object.entries(files).find(([p]) => p.endsWith(`/${name}.view.txt`));
  return (hit && parseView(hit[1])) || { ...FALLBACK_VIEW };
}
