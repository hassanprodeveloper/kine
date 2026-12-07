// The bounded journal transcript a `replay` backend receives on a provider switch (spec 18 §5 "`replay` backends", DL-136 (3)).
// Vendor-neutral: reads only the journal.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { OpenProject } from '../../project/service';
import { journalSummary, type SummaryTurn } from './summary';

export const TRANSCRIPT_HEADING = '# Earlier turns in this film (another provider)';

const byteLength = (s: string): number => Buffer.byteLength(s, 'utf8');

function readContent(project: OpenProject, rel: string): Record<string, unknown> | undefined {
  try {
    const v: unknown = JSON.parse(readFileSync(join(project.root, rel), 'utf8'));
    return typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Journaled assistant turns that carry an `output`, newest first; `brain.*` and failed turns are skipped. */
function decisions(project: OpenProject): SummaryTurn[] {
  const rows = project.db.sqlite
    .prepare("SELECT step, created_at AS createdAt, content_rel_path AS rel FROM brain_turn WHERE role = 'assistant' AND step NOT LIKE 'brain.%' ORDER BY created_at DESC, rowid DESC")
    .all() as { step: string; createdAt: number; rel: string }[];
  const out: SummaryTurn[] = [];
  for (const r of rows) {
    const c = readContent(project, r.rel);
    if (c === undefined || !('output' in c)) continue; // a failed turn is not a decision
    out.push({ step: r.step, createdAt: r.createdAt, output: c.output });
  }
  return out;
}

/** Whole turns, newest first, while the UTF-8 size of the text stays within `budgetBytes`; `null` (no declared limit) gives the journal summary. */
export function buildTranscript(project: OpenProject, o: { budgetBytes: number | null }): string {
  const turns = decisions(project);
  if (o.budgetBytes === null) return journalSummary(turns);
  const blocks: string[] = [];
  const text = (bs: string[]): string => [TRANSCRIPT_HEADING, ...bs].join('\n\n');
  for (const t of turns) {
    const next = [...blocks, `## ${t.step}\n${JSON.stringify(t.output) ?? 'null'}`];
    if (byteLength(text(next)) > o.budgetBytes) break;
    blocks.push(next[next.length - 1]!);
  }
  return blocks.length === 0 ? '' : text(blocks);
}

/** The bytes a transcript may take: the backend's input limit minus this request's system and user text, floored at 0 (A-FB3-T03-1). */
export function transcriptBudget(maxInputTokens: number | undefined, system: string, user: string): number | null {
  return maxInputTokens === undefined ? null : Math.max(0, maxInputTokens - byteLength(system) - byteLength(user));
}

/** The backend the film moved away from, when this backend's first film turn after a switch is about to run (A-FB3-T03-2). */
export function switchedFrom(project: OpenProject, backendId: string): string | undefined {
  const last = project.db.sqlite
    .prepare("SELECT t.rowid AS n, r.backend AS backend FROM brain_turn t JOIN llm_run r ON r.id = t.run_id WHERE t.role = 'assistant' AND t.step NOT LIKE 'brain.%' ORDER BY t.rowid DESC LIMIT 1")
    .get() as { n: number; backend: string } | undefined;
  if (last === undefined || last.backend === backendId) return undefined;
  const switches = project.db.sqlite
    .prepare("SELECT content_rel_path AS rel FROM brain_turn WHERE step = 'brain.switch' AND rowid > ?")
    .all(last.n) as { rel: string }[];
  const recorded = switches.some((s) => readContent(project, s.rel)?.to === backendId);
  return recorded ? undefined : last.backend;
}

/** True when a film turn ran on another backend after the session's last turn (the session never saw it; A-FB3-T03-3). */
export function otherBackendSince(project: OpenProject, sessionId: string, backendId: string): boolean {
  const r = project.db.sqlite
    .prepare(
      "SELECT 1 AS x FROM brain_turn t JOIN llm_run r ON r.id = t.run_id WHERE t.role = 'assistant' AND t.step NOT LIKE 'brain.%' AND r.backend != ? AND t.rowid > (SELECT COALESCE(MAX(rowid), 0) FROM brain_turn WHERE session_id = ?) LIMIT 1",
    )
    .get(backendId, sessionId);
  return r !== undefined;
}
