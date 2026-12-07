// film.setBrain (DL-134, spec 18 §2): merges the given fields over the film's brain, validates them against the
// registered backend and its manifest, and stores the result. Refused while a film step runs. Changing the backend or
// model does nothing else in FB1 (the session rebuild is FB2).
import { FilmSetBrainPayloadSchema, FilmSetBrainResultSchema, type BrainSettings } from '@kine/schema';
import { kineError } from '../../errors';
import { readBrain, writeBrain } from '../../llm/brain/film-brain';
import { discoverSteps } from '../../llm/steps/registry';
import type { LlmRegistry } from '../../llm/registry';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

/** The brain must name a registered backend, a model it offers and a well-formed effort (shared with `project.create`). */
export async function validateBrain(registry: LlmRegistry, brain: BrainSettings, at: number): Promise<void> {
  const backend = registry.list().find((b) => b.id === brain.backend);
  if (backend === undefined) throw kineError('invalid_request', `Unknown backend "${brain.backend}"`, { at });
  const { models } = await backend.capabilities();
  if (models !== 'free-text' && !models.includes(brain.model)) {
    throw kineError('invalid_request', `Backend "${brain.backend}" has no model "${brain.model}"`, { at });
  }
}

export const command = defineCommand({
  type: 'film.setBrain',
  payload: FilmSetBrainPayloadSchema,
  result: FilmSetBrainResultSchema,
  stream: 'project',
  async handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const current = readBrain(open.db.sqlite);
    const next: BrainSettings = {
      backend: payload.backend ?? current.backend,
      model: payload.model ?? current.model,
      effort: payload.effort ?? current.effort,
    };
    await validateBrain(ctx.engine.get('llmRegistry'), next, ctx.now);
    const filmSteps = discoverSteps().list().filter((s) => s.scope === 'film').map((s) => s.id);
    return open.tx((tx) => {
      const running = tx.sqlite.prepare("SELECT step FROM llm_run WHERE status = 'running'").all() as { step: string }[];
      if (running.some((r) => filmSteps.includes(r.step))) {
        throw kineError('invalid_request', 'film_busy: a step of this film is running; change the brain when it finishes', { at: ctx.now });
      }
      writeBrain(tx, next);
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      open.events.emit([{ type: 'brain.updated', entityId: row.id, data: { projectId: row.id, state: 'none', estTokens: 0, turns: 0 } }], emitCtx);
      return { brain: next };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
