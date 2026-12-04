// sheet.writePrompt (S4-T03, W12): Claude writes the sheet prompt for an existing variant (DL-84). The run is recorded on the subject's
// node; the locked variants of the subject are attached automatically (W11). Nothing else is created.
import { SheetWritePromptPayloadSchema, SheetWritePromptResultSchema, SubjectFieldsSchema, type SheetWritePromptInput, type SubjectKind } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import type { SqliteDb } from '../../db/sqlite';
import { designCardText } from '../../assets/design-card';
import { sheetStyleText } from '../../domain/sheet-prompt';
import { sheetOutputSpec } from '../../llm/templates/sheet';
import { SHEET_WRITE_PROMPT_STEP_ID, sheetAspectRatio } from '../../llm/steps/sheet-write-prompt';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { resolveSheetModel } from './generate';

export const mimeOf = (relPath: string, mime: string | null): string => mime ?? (/\.jpe?g$/i.test(relPath) ? 'image/jpeg' : 'image/png');

/** The step input of a variant: subject row, picked references and the subject's locked variants (auto-attached). */
export function buildWritePromptInput(
  sqlite: SqliteDb,
  p: {
    lookId: string;
    referenceAssetIds: string[];
    skillIds: string[];
    description?: string | undefined;
    /** DL-98 revise: the source take's image goes first as the primary reference. */
    revise?: { primary: { relPath: string; mime: string }; instruction: string; issueIds?: string[] | undefined } | undefined;
  },
  aspectOf: (kind: SubjectKind) => string | null,
  at: number,
): SheetWritePromptInput {
  const subject = sqlite
    .prepare(
      'SELECT s.id, s.node_id, s.name, s.kind, l.name AS look_name, l.description, l.variant_kind, s.fields_json FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ? AND s.deleted_at IS NULL',
    )
    .get(p.lookId) as { id: string; node_id: string; name: string; kind: SubjectKind; look_name: string; description: string; variant_kind?: string | null; fields_json: string } | undefined;
  if (subject === undefined) throw kineError('invalid_request', `unknown look ${p.lookId}`, { at });
  const description = p.description ?? subject.description;
  const fields = SubjectFieldsSchema.parse(JSON.parse(subject.fields_json));
  const assetOf = sqlite.prepare("SELECT rel_path, mime FROM asset WHERE id = ? AND kind = 'image' AND state = 'ready'");
  const references = p.referenceAssetIds.map((id) => {
    const a = assetOf.get(id) as { rel_path: string; mime: string | null } | undefined;
    if (a === undefined) throw kineError('invalid_request', `unknown reference image ${id}`, { at });
    return { relPath: a.rel_path, mime: mimeOf(a.rel_path, a.mime) };
  });
  const locked = sqlite
    .prepare('SELECT l.name, a.rel_path, a.mime FROM look l JOIN asset a ON a.id = l.locked_sheet_asset_id WHERE l.subject_id = ? ORDER BY l.id')
    .all(subject.id) as { name: string; rel_path: string; mime: string | null }[];
  return {
    nodeId: subject.node_id,
    subjectId: subject.id,
    kind: subject.kind,
    subjectName: subject.name,
    name: subject.look_name,
    description,
    designCard: designCardText(subject.kind, subject.name, fields, { name: subject.look_name, description, variantKind: subject.variant_kind ?? null }),
    outputSpec: sheetOutputSpec(subject.kind),
    aspectRatio: aspectOf(subject.kind),
    references,
    lockedVariants: locked.map((l) => ({ name: l.name, relPath: l.rel_path, mime: mimeOf(l.rel_path, l.mime) })),
    style: sheetStyleText(sqlite),
    skillIds: p.skillIds,
    ...(p.revise === undefined
      ? {}
      : {
          mode: 'revise' as const,
          primary: p.revise.primary,
          instruction: p.revise.instruction,
          ...(p.revise.issueIds !== undefined ? { issueIds: p.revise.issueIds } : {}),
        }),
  };
}

/** The ready image of a take of this look's sheet card (the primary reference of a revision), else `invalid_request`. */
export function sourceTakeImage(sqlite: SqliteDb, lookId: string, takeId: string, at: number): { relPath: string; mime: string } {
  const row = sqlite
    .prepare(
      "SELECT a.rel_path, a.mime FROM take t JOIN card c ON c.id = t.card_id JOIN asset a ON a.id = t.output_asset_id WHERE t.id = ? AND c.look_id = ? AND c.kind = 'sheet' AND a.kind = 'image' AND a.state = 'ready'",
    )
    .get(takeId, lookId) as { rel_path: string; mime: string | null } | undefined;
  if (row === undefined) throw kineError('invalid_request', `take ${takeId} is not a finished sheet of this look`, { at });
  return { relPath: row.rel_path, mime: mimeOf(row.rel_path, row.mime) };
}

export const command = defineCommand({
  type: 'sheet.writePrompt',
  payload: SheetWritePromptPayloadSchema,
  result: SheetWritePromptResultSchema,
  stream: 'project',
  async handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const manifest = resolveSheetModel(ctx, open.db.sqlite, payload.modelId);
    let revise: Parameters<typeof buildWritePromptInput>[1]['revise'];
    if (payload.mode === 'revise') {
      if (payload.fromTakeId === undefined) throw kineError('invalid_request', 'revise needs the take to revise', { at: ctx.now });
      revise = { primary: sourceTakeImage(open.db.sqlite, payload.lookId, payload.fromTakeId, ctx.now), instruction: payload.description ?? '' };
    }
    const input = buildWritePromptInput(open.db.sqlite, { ...payload, revise }, (kind) => sheetAspectRatio(kind, manifest), ctx.now);
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: SHEET_WRITE_PROMPT_STEP_ID, nodeId: input.nodeId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    return { prompt: (result.output as { prompt: string }).prompt };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
