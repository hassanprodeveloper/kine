// llm.runResult (V14-T10, A-V14-T10-1): the parsed result file of one succeeded llm run, or null when the run has none (yet).
// The path comes from `llm_run.result_rel_path` and must stay inside the project folder.
import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { LlmRunResultPayloadSchema, LlmRunResultResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'llm.runResult',
  payload: LlmRunResultPayloadSchema,
  result: LlmRunResultResultSchema,
  stream: 'project',
  handle(ctx, { runId }): unknown {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const row = open.db.sqlite.prepare("SELECT result_rel_path AS rel FROM llm_run WHERE id = ? AND status = 'succeeded'").get(runId) as { rel: string | null } | undefined;
    if (row === undefined || row.rel === null) return null;
    const abs = join(open.root, row.rel);
    const back = relative(open.root, abs);
    if (back.startsWith('..') || isAbsolute(back)) return null;
    try {
      return JSON.parse(readFileSync(abs, 'utf8')) as unknown;
    } catch {
      return null;
    }
  },
});
