// issue.remember (DL-100 (2)): "Remember this for this film" makes a candidate lesson from one analysed issue at once
// (no ≥ 2 takes rule); an existing lesson of the same category + scope gains evidence instead of a duplicate.
import { IssueRememberPayloadSchema, LessonResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { proposeLessons } from '../../lessons/propose-for-issues';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'issue.remember',
  payload: IssueRememberPayloadSchema,
  result: LessonResultSchema,
  stream: 'project',
  async handle(ctx, { issueId }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const row = open.db.sqlite.prepare('SELECT category FROM issue WHERE id = ?').get(issueId) as { category: string | null } | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown issue ${issueId}`, { at: ctx.now });
    if (row.category === null) throw kineError('invalid_request', `issue ${issueId} has not been analysed yet`, { at: ctx.now });
    const [lessonId] = await proposeLessons(ctx, open, [issueId], true);
    if (lessonId === undefined) throw kineError('invalid_request', 'Claude found no general lesson in this issue', { at: ctx.now });
    return { lessonId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
