// filmContext.update (V17-T11, B-H3, A-V17-3): `propose` runs the `filmContext.update` step on the Film node and stores
// nothing (read the result with `llm.runResult {runId}`); `write` stores the text as the next `context/film.md` revision.
// No new event: the dialog refetches `film.context` when this command resolves.
import { FilmContextUpdatePayloadSchema, FilmContextUpdateResultSchema } from '@kine/schema';
import { writeFilmContext } from '../../context/film';
import { FILM_NODE_POS } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { KineErrorException, kineError } from '../../errors';
import { FILM_CONTEXT_UPDATE_STEP_ID, type FilmContextUpdateInput } from '../../llm/steps/film-context-update';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { readFilmContext } from '../../queries/film-context';

export const command = defineCommand({
  type: 'filmContext.update',
  payload: FilmContextUpdatePayloadSchema,
  result: FilmContextUpdateResultSchema,
  stream: 'project',
  async handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    if (payload.mode === 'write') {
      const markdown = payload.markdown.trim() + '\n';
      const { rev } = writeFilmContext(open, markdown, payload.source, ctx.now);
      return { rev, words: markdown.trim().split(/\s+/).length };
    }
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const scenes = (
      sqlite.prepare('SELECT slugline, summary FROM scene WHERE approved_at IS NOT NULL ORDER BY order_key, id').all() as { slugline: string | null; summary: string | null }[]
    ).map((s, i) => ({ number: i + 1, slugline: s.slugline ?? '', summary: s.summary ?? '' }));
    const looks = sqlite
      .prepare('SELECT s.name AS subject, l.name AS look FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.locked_at IS NOT NULL ORDER BY s.name, l.name')
      .all() as { subject: string; look: string }[];
    const brief = (sqlite.prepare('SELECT brief_json AS b FROM project LIMIT 1').get() as { b: string | null } | undefined)?.b ?? '';
    const input: FilmContextUpdateInput = { current: readFilmContext(open)?.markdown ?? '', brief, scenes, looks };
    const nodeId = open.tx((tx) => ensureNode(tx, { now: ctx.now, emit: (i) => open.events.emit(i) }, { type: 'film', canvas: 'root', refId: null, idemKey: 'film:root', state: 'ready', ...FILM_NODE_POS }).nodeId);
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: FILM_CONTEXT_UPDATE_STEP_ID, nodeId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    if (result.runId === undefined) throw kineError('internal', 'the run has no id', { at: ctx.now });
    return { runId: result.runId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
