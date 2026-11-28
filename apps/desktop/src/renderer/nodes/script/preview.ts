// The Script node's mono preview (canvas-nodes.md "Mono preview", canvas-full-pipeline.html k-doc) and its counts.
import type { ScriptRun } from '../../canvas/design/ScriptNodeView';

/** The reference k-doc shows a seven-line excerpt (slugline, action, cue, dialogue); the node shows the same. */
export const PREVIEW_LINES = 7;

/** Sluglines and character cues are upper-case lines: they render bold, as the reference `<b>` runs. */
function isStrong(line: string): boolean {
  const t = line.trim();
  return /\p{L}/u.test(t) && t === t.toUpperCase();
}

/** Splits the script text into runs; `maxLines` cuts the excerpt, `null` keeps every line (Open). */
export function previewRuns(text: string, maxLines: number | null = PREVIEW_LINES): ScriptRun[] {
  const all = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  const lines = maxLines === null ? all : all.slice(0, maxLines);
  const runs: ScriptRun[] = [];
  const plain = (s: string): void => {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.strong !== true) last.text += s;
    else runs.push({ text: s });
  };
  lines.forEach((line, i) => {
    if (i > 0) plain('\n');
    if (line !== '' && isStrong(line)) runs.push({ text: line, strong: true });
    else if (line !== '') plain(line);
  });
  return runs;
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/** "N scenes", "N characters", "N locations" (canvas-nodes.md Script counts), from the project snapshot. */
export function scriptCounts(scenes: number, subjects: readonly { kind?: string }[]): string[] {
  const of = (kind: string): number => subjects.filter((s) => s.kind === kind).length;
  return [count(scenes, 'scene', 'scenes'), count(of('character'), 'character', 'characters'), count(of('location'), 'location', 'locations')];
}
