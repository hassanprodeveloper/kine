// style.derive (V3-T05, DL-111): asks Claude (`look.derive`) for the six style-axis texts from a description and/or a
// ready image asset. Stores nothing and emits no project event; the run is logged by the runner. The user edits and locks the result.
import { StyleDerivePayloadSchema, StyleDeriveResultSchema, type LookDeriveInput, type LookDeriveOutput } from '@kine/schema';
import { FILM_NODE_POS } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { KineErrorException, kineError } from '../../errors';
import { LOOK_DERIVE_STEP_ID } from '../../llm/steps/look-derive';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'style.derive',
  payload: StyleDerivePayloadSchema,
  result: StyleDeriveResultSchema,
  stream: 'project',
  async handle(ctx, { description, imageAssetId }) {
    const open = openUnlockedProject(ctx);
    let image: LookDeriveInput['image'];
    if (imageAssetId !== undefined) {
      const a = open.db.sqlite.prepare('SELECT kind, state, rel_path AS relPath, mime FROM asset WHERE id = ?').get(imageAssetId) as
        | { kind: string; state: string; relPath: string | null; mime: string | null }
        | undefined;
      if (a === undefined || a.kind !== 'image' || a.state !== 'ready' || a.relPath === null || a.mime === null) {
        throw kineError('invalid_request', 'Choose a finished image to derive the look from.', { at: ctx.now });
      }
      image = { relPath: a.relPath, mime: a.mime };
    }
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    // Node-first (04 §2): the run needs a node; the root `film` node, as the film guide run uses.
    const nodeId = open.tx((tx) => ensureNode(tx, { now: ctx.now, emit: (i) => open.events.emit(i) }, { type: 'film', canvas: 'root', refId: null, idemKey: 'film:root', state: 'ready', ...FILM_NODE_POS }).nodeId);
    const input: LookDeriveInput = { nodeId, ...(description !== undefined && description !== '' ? { description } : {}), ...(image !== undefined ? { image } : {}) };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: LOOK_DERIVE_STEP_ID, nodeId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    return result.output as LookDeriveOutput;
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
