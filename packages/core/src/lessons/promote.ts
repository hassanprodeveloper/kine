// DL-100 (2): which recurring issues become candidate lessons. Pure code, no LLM: group by category + scope key, and a group
// is a candidate when it spans >= 2 different takes and at least one issue has a likely cause other than `random`.
import type { IssueCategory, LESSON_SCOPE_KINDS, LikelyCause } from '@kine/schema';

type LessonScopeKind = (typeof LESSON_SCOPE_KINDS)[number];

export interface GroupableIssue {
  id: string;
  takeId: string;
  category: IssueCategory | null;
  likelyCause: LikelyCause | null;
  /** The take card's look, if any. */
  lookId: string | null;
  subjectIds: string[];
  modelId: string | null;
  cardKind: string;
  lessonId: string | null;
}

export interface LessonScopeKey {
  scopeKind: LessonScopeKind;
  scopeId: string | null;
  modelId: string | null;
  cardKind: string | null;
}

/** Scope key: look, else subject, else model + card kind (card kind alone when the model is unknown). */
export function scopeOf(i: GroupableIssue): LessonScopeKey {
  if (i.lookId !== null) return { scopeKind: 'look', scopeId: i.lookId, modelId: null, cardKind: null };
  const subject = i.subjectIds[0];
  if (subject !== undefined) return { scopeKind: 'subject', scopeId: subject, modelId: null, cardKind: null };
  if (i.modelId !== null) return { scopeKind: 'model', scopeId: i.modelId, modelId: i.modelId, cardKind: i.cardKind };
  return { scopeKind: 'card_kind', scopeId: i.cardKind, modelId: null, cardKind: i.cardKind };
}

export interface IssueGroup extends LessonScopeKey {
  category: IssueCategory;
  issues: GroupableIssue[];
  /** Distinct takes, in first-seen order. */
  takeIds: string[];
  candidate: boolean;
}

export const groupKey = (category: string, s: LessonScopeKey): string => `${category}|${s.scopeKind}|${s.scopeId ?? ''}|${s.cardKind ?? ''}`;

export function groupIssues(issues: readonly GroupableIssue[]): IssueGroup[] {
  const groups = new Map<string, IssueGroup>();
  for (const i of issues) {
    if (i.category === null) continue;
    const scope = scopeOf(i);
    const key = groupKey(i.category, scope);
    let g = groups.get(key);
    if (g === undefined) {
      g = { ...scope, category: i.category, issues: [], takeIds: [], candidate: false };
      groups.set(key, g);
    }
    g.issues.push(i);
    if (!g.takeIds.includes(i.takeId)) g.takeIds.push(i.takeId);
  }
  for (const g of groups.values()) {
    g.candidate = g.takeIds.length >= 2 && g.issues.some((i) => i.likelyCause !== null && i.likelyCause !== 'random');
  }
  return [...groups.values()];
}
