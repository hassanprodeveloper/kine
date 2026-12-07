// sheet.revise (S19-T03, DL-98 (3)): Claude writes a delta prompt from the source take (the primary reference) and the
// instruction, then a new take is created on the same sheet card with `parent_take_id = fromTakeId`, through the
// `sheet.generate` take path. The model must take reference images; nothing is overwritten.
import { SheetRevisePayloadSchema, SheetReviseResultSchema, type ModelManifest } from '@kine/schema';
import type * as z from 'zod';
import { KineErrorException, kineError } from '../../errors';
import { sheetAspectRatio, SHEET_WRITE_PROMPT_STEP_ID } from '../../llm/steps/sheet-write-prompt';
import { extendInstruction } from '../../film/presets';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';
import { createSheetTake, resolveSheetModel } from './generate';
import { buildWritePromptInput, sourceTakeImage } from './write-prompt';

const takesReferences = (m: ModelManifest): boolean => m.modality === 'image' && m.capabilities.refs.images > 0;

export const command = defineCommand({
  type: 'sheet.revise',
  payload: SheetRevisePayloadSchema,
  result: SheetReviseResultSchema,
  stream: 'project',
  handle: (ctx, payload) => reviseSheet(ctx, payload),
});

/** The sheet revise path; `take.revise` calls it for sheet cards (S20-T05). */
export async function reviseSheet(ctx: HandlerCtx, payload: z.output<typeof SheetRevisePayloadSchema>): Promise<{ takeId: string }> {
  {
    const open = openUnlockedProject(ctx);
    const extend = payload.mode === 'extend';
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    // No `fromTakeId` = edit by prompt (V4-T04): revise from the take that holds the look's locked sheet.
    let fromTakeId = payload.fromTakeId;
    if (fromTakeId === undefined) {
      const row = sqlite
        .prepare("SELECT t.id FROM look l JOIN card c ON c.look_id = l.id AND c.kind = 'sheet' AND c.deleted_at IS NULL JOIN take t ON t.card_id = c.id AND t.output_asset_id = l.locked_sheet_asset_id WHERE l.id = ? AND l.locked_sheet_asset_id IS NOT NULL ORDER BY t.number DESC")
        .get(payload.lookId) as { id: string } | undefined;
      if (row === undefined) throw kineError('invalid_request', 'not_locked: lock a version first', { at: ctx.now });
      fromTakeId = row.id;
    }
    const primary = sourceTakeImage(sqlite, payload.lookId, fromTakeId, ctx.now);

    // Default model: the source take's own when it takes references, else the project default.
    let manifest: ModelManifest;
    if (payload.modelId !== undefined) manifest = resolveSheetModel(ctx, sqlite, payload.modelId);
    else {
      const src = (sqlite.prepare('SELECT model_id FROM take WHERE id = ?').get(fromTakeId) as { model_id: string | null }).model_id;
      const own = src === null ? undefined : ctx.engine.get('catalog').get(src);
      manifest = own !== undefined && own.modality === 'image' && takesReferences(own) ? own : resolveSheetModel(ctx, sqlite, undefined);
    }
    if (!takesReferences(manifest)) throw kineError('invalid_request', `${manifest.displayName} cannot use a reference image`, { at: ctx.now });

    // The step's mode stays `revise` for `extend` too: the source sheet is the primary reference and `extendInstruction` carries the extend wording.
    const input = buildWritePromptInput(
      sqlite,
      { lookId: payload.lookId, referenceAssetIds: [], skillIds: [], revise: { primary, instruction: extend ? extendInstruction(payload.instruction) : payload.instruction, issueIds: payload.issueIds } },
      (kind) => sheetAspectRatio(kind, manifest),
      ctx.now,
    );
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SHEET_WRITE_PROMPT_STEP_ID, nodeId: input.nodeId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const prompt = (result.output as { prompt: string }).prompt;

    const { takeIds } = open.tx((tx) =>
      createSheetTake(ctx, open, tx, { lookId: payload.lookId, prompt, modelId: manifest.id, parentTakeId: fromTakeId, references: [primary], ...(extend ? { companion: true } : {}) }),
    );
    return { takeId: takeIds[0]! };
  }
}

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'quote' } as const;
