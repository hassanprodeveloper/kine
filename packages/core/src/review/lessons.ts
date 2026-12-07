// V9-T07 (DL-100 (2)(5), DL-110): issues found by `take.review` feed the lessons path exactly as reported issues do. The regression
// count is written in its own transaction, then the proposal runs outside it; a failed proposal never fails the review, and the
// issues stay unlinked until the next run. Lessons still reach only `take.revise` (DL-110).
import type { HandlerCtx } from '../commands/define';
import { emitLessonUpserted } from '../commands/lesson/transition';
import { proposeLessons } from '../lessons/propose-for-issues';
import { recordRegressions } from '../lessons/regress';
import type { OpenProject } from '../project/service';

/** Call after the review's issues are stored. Returns the lesson ids a proposal wrote (empty when none or when it failed). */
export async function afterReviewIssues(
  ctx: HandlerCtx,
  open: OpenProject,
  takeId: string,
  issueIds: readonly string[],
  categories: readonly string[],
): Promise<string[]> {
  open.tx((tx) => {
    recordRegressions(tx.sqlite, takeId, categories, ctx.now, (lessonId, patch) => emitLessonUpserted(open, ctx, lessonId, patch));
  });
  if (issueIds.length === 0) return [];
  try {
    return await proposeLessons(ctx, open, issueIds, false);
  } catch {
    return [];
  }
}
