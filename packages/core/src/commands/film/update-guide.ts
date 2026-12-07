// film.updateGuide (DL-97 (4), plan §6.5): the user's edit of the film guide. Same heading and word checks as the
// `film.writeGuide` step; success writes the next revision with source `user`. No new event: `project.updated` is
// strict and has no guide field, so the renderer refetches `film.guide` when this command resolves; a Claude rewrite
// is seen through the existing `llm.run.updated` event of the `film.writeGuide` run.
import { FilmUpdateGuidePayloadSchema, FilmUpdateGuideResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { writeGuideIn } from '../../film/guide';
import { guideIssues } from '../../llm/steps/film-write-guide';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'film.updateGuide',
  payload: FilmUpdateGuidePayloadSchema,
  result: FilmUpdateGuideResultSchema,
  stream: 'project',
  handle(ctx, { markdown }) {
    const open = openUnlockedProject(ctx);
    const issues = guideIssues(markdown);
    if (issues.length > 0) throw kineError('invalid_request', `The guide cannot be saved: ${issues.join('; ')}`, { at: ctx.now });
    return open.tx((tx) => {
      const { rev } = writeGuideIn(tx, open.root, markdown.trim() + '\n', 'user', ctx.now);
      return { rev };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
