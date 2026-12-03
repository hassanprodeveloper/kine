// DL-100 (5): regression guard. When an issue is analysed on a take whose run was given a lesson of the same category,
// the lesson did not help: `regress_count += 1`; at REGRESS_RETIRE_AT it becomes `retired` and `lessonsFor` skips it.
// The take names its run in `request_json.revise.runId` (set by `take.revise`); the run's `lessons_json` lists the lessons it got.
import type { OpenProject } from '../project/service';

export const REGRESS_RETIRE_AT = 2;

interface LessonRow { id: string; category: string | null; status: string; regress_count: number }

/** Counts one regression per applied approved lesson whose category is among `categories`; returns the ids retired by it. */
export function recordRegressions(sqlite: OpenProject['db']['sqlite'], takeId: string, categories: readonly string[], now: number, onChange?: (lessonId: string, patch: { status?: 'retired'; regress_count: number; updated_at: number }) => void): string[] {
  const cats = new Set(categories);
  if (cats.size === 0) return [];
  const take = sqlite.prepare('SELECT request_json FROM take WHERE id = ?').get(takeId) as { request_json: string } | undefined;
  if (take === undefined) return [];
  let runId: unknown;
  try {
    const revise = (JSON.parse(take.request_json) as { revise?: { runId?: unknown } }).revise;
    runId = revise?.runId;
  } catch { return []; }
  if (typeof runId !== 'string') return [];
  const run = sqlite.prepare('SELECT lessons_json FROM llm_run WHERE id = ?').get(runId) as { lessons_json: string | null } | undefined;
  if (run?.lessons_json == null) return [];
  let given: unknown;
  try { given = JSON.parse(run.lessons_json); } catch { return []; }
  if (!Array.isArray(given)) return [];

  const retired: string[] = [];
  for (const id of given) {
    if (typeof id !== 'string') continue;
    const l = sqlite.prepare('SELECT id, category, status, regress_count FROM lesson WHERE id = ?').get(id) as LessonRow | undefined;
    if (l === undefined || l.status !== 'approved' || l.category === null || !cats.has(l.category)) continue;
    const n = l.regress_count + 1;
    if (n >= REGRESS_RETIRE_AT) {
      sqlite.prepare("UPDATE lesson SET regress_count = ?, status = 'retired', updated_at = ? WHERE id = ?").run(n, now, l.id);
      retired.push(l.id);
      onChange?.(l.id, { status: 'retired', regress_count: n, updated_at: now });
    } else {
      sqlite.prepare('UPDATE lesson SET regress_count = ?, updated_at = ? WHERE id = ?').run(n, now, l.id);
      onChange?.(l.id, { regress_count: n, updated_at: now });
    }
  }
  return retired;
}
