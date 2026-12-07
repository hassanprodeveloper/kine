// The journal summary a new film session starts from (spec 18 §4.4): by code, no LLM call, vendor-neutral.
export const SUMMARY_HEADING = '# Earlier decisions in this film';
export const SUMMARY_MAX_CHARS = 2000;

export interface SummaryTurn {
  step: string;
  createdAt: number;
  output: unknown;
}

/** Newest step first, one line per step from its most recent output; whole lines dropped from the oldest end to fit. */
export function journalSummary(turns: readonly SummaryTurn[]): string {
  const latest = new Map<string, SummaryTurn>();
  for (const t of turns) {
    if (t.step.startsWith('brain.')) continue;
    const have = latest.get(t.step);
    if (have === undefined || t.createdAt >= have.createdAt) latest.set(t.step, t);
  }
  const lines = [...latest.values()].sort((a, b) => b.createdAt - a.createdAt).map((t) => `- ${t.step}: ${JSON.stringify(t.output) ?? 'null'}`);
  if (lines.length === 0) return '';
  const text = (ls: string[]): string => [SUMMARY_HEADING, ...ls].join('\n');
  while (lines.length > 1 && text(lines).length > SUMMARY_MAX_CHARS) lines.pop();
  const only = lines[0]!;
  const room = SUMMARY_MAX_CHARS - SUMMARY_HEADING.length - 1;
  if (lines.length === 1 && only.length > room) lines[0] = `${only.slice(0, room - 1)}…`;
  return text(lines);
}
