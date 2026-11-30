// Scene text (S2-T07, ruling A-5): each scene's slice of the approved script, cut between its slugline and the next
// scene's slugline. Deterministic, no model call. A scene whose slugline is null or not found in the script gets `null`.

/** Scene heading lines (same shape as the chunk splitter, `llm/steps/script-extract-chunks.ts`). */
const HEADING = /^\s*(?:INT\.\s*\/\s*EXT\.|EXT\.\s*\/\s*INT\.|INT\.|EXT\.|I\/E\b)/i;

const norm = (s: string): string => s.trim().toLowerCase();

/**
 * `sluglines` are in scene order. Each is searched for as a whole line, from the end of the previous match, so a repeated
 * slugline maps to successive occurrences. A scene ends at the first of: the next extracted scene's slugline (whatever
 * its shape, so `LATER` or `INT KITCHEN` still bounds the scene before it) or the next heading line; else the script end.
 */
export function cutSceneTexts(script: string, sluglines: readonly (string | null)[]): (string | null)[] {
  const lines = script.split(/(?<=\n)/);
  const offsets: number[] = [];
  let pos = 0;
  for (const l of lines) {
    offsets.push(pos);
    pos += l.length;
  }
  let from = 0;
  const starts = sluglines.map((slug): number | null => {
    if (slug === null || norm(slug) === '') return null;
    const start = lines.findIndex((l, i) => i >= from && norm(l) === norm(slug));
    if (start < 0) return null;
    from = start + 1;
    return start;
  });
  return starts.map((start, i) => {
    if (start === null) return null;
    let end = starts.slice(i + 1).find((s): s is number => s !== null) ?? lines.length;
    for (let l = start + 1; l < end; l++) {
      if (HEADING.test(lines[l]!)) end = l;
    }
    const text = script.slice(offsets[start]!, end < lines.length ? offsets[end]! : script.length).trim();
    return text === '' ? null : text;
  });
}
