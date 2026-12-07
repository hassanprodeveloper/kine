// DL-100 (4): the approved lessons one generation receives. Pure read, no LLM. Only lessons whose scope matches the
// generation count; rank look > subject > model + card kind (card kind alone) > film, then evidence, then recency;
// at most 5 lessons and about 150 words. The film is the open project, so `filmId` is not a filter here.
import type { OpenProject } from '../project/service';

export const LESSON_MAX_COUNT = 5;
export const LESSON_MAX_WORDS = 150;

export interface LessonsForKey {
  filmId: string;
  subjectIds: readonly string[];
  lookIds: readonly string[];
  modelId: string | null;
  cardKind: string;
}

export interface AppliedLesson {
  id: string;
  text: string;
}

interface Row {
  id: string; text: string; scope_kind: string; scope_id: string | null; model_id: string | null; card_kind: string | null;
  evidence_count: number; updated_at: number;
}

const RANK: Record<string, number> = { look: 0, subject: 1, model: 2, card_kind: 2, film: 3 };
const words = (t: string): number => t.split(/\s+/).filter((w) => w !== '').length;

function matches(r: Row, k: LessonsForKey): boolean {
  switch (r.scope_kind) {
    case 'film': return true;
    case 'look': return r.scope_id !== null && k.lookIds.includes(r.scope_id);
    case 'subject': return r.scope_id !== null && k.subjectIds.includes(r.scope_id);
    case 'model': return k.modelId !== null && r.model_id === k.modelId && r.card_kind === k.cardKind;
    case 'card_kind': return r.card_kind === k.cardKind;
    default: return false;
  }
}

/** PL-51: an app-wide model lesson ranks after this film's model lessons and before whole-film ones; it shares the cap. */
const APP_RANK = 2.5;

export function lessonsFor(sqlite: OpenProject['db']['sqlite'], key: LessonsForKey, appLessons: readonly AppliedLesson[] = []): AppliedLesson[] {
  const film = (sqlite.prepare("SELECT id, text, scope_kind, scope_id, model_id, card_kind, evidence_count, updated_at FROM lesson WHERE status = 'approved'").all() as Row[])
    .filter((r) => matches(r, key))
    .map((r) => ({ id: r.id, text: r.text, rank: RANK[r.scope_kind] ?? 9, evidence: r.evidence_count, updated: r.updated_at }));
  const rows = [...film, ...appLessons.map((a, i) => ({ id: a.id, text: a.text, rank: APP_RANK, evidence: 0, updated: -i }))]
    .sort((a, b) => a.rank - b.rank || b.evidence - a.evidence || b.updated - a.updated || a.id.localeCompare(b.id));
  const out: AppliedLesson[] = [];
  let total = 0;
  for (const r of rows) {
    if (out.length >= LESSON_MAX_COUNT) break;
    const w = words(r.text);
    if (out.length > 0 && total + w > LESSON_MAX_WORDS) break;
    out.push({ id: r.id, text: r.text });
    total += w;
  }
  return out;
}
