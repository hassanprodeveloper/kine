// sheet.generate (03 §3 "→ card.generate", Q-2-45): node-first take creation for a look's `sheet` card. The take, its first
// attempt (`waiting`) and the events commit in one transaction; the committed `attempt.updated` starts the tracker as for
// shots (Q-1-40) and Seedream's sync path finishes it (Q-2-47, 2.05). `n` is 1 per call (DL-16).
import { SheetGeneratePayloadSchema, SheetGenerateResultSchema } from '@kine/schema';
import { lockedSheetMessage } from '../../domain/lock';
import { wantsDraftFor } from '../../domain/draft';
import { lookUse } from '../../domain/subjects';
import { createTakes } from '../../domain/generate-takes';
import { defaultSheetPrompt, loadLook, parseJson, resolveSheetModel } from '../../domain/sheet-prompt';
export { defaultSheetPrompt, loadLook, resolveSheetModel };
import { kineError } from '../../errors';
import { evaluateRules } from '../../providers/rules';
import type { SqliteDb } from '../../db/sqlite';
import type { ProjectTx } from '../../project/hooks';
import type { OpenProject } from '../../project/service';
import { nextSheetVersion, sheetRelPath } from '../../storage/sheet-path';
import { ulid } from 'ulid';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';

/** Q-2-17: 16:9, 3,686,400 px, inside Seedream 5.5's 921,600-8,294,400 range (06 §1), so the three-view thirds hold. */
const SHEET_SIZE = '2560x1440';
/** V4-T10 (DL-115): the draft size, 16:9 at 921,600 px, the minimum of Seedream 5.5's 921,600-8,294,400 range (06 §1). */
export const SHEET_DRAFT_SIZE = '1280x720';

/** Highest `sheet_vNN` already promised by this card's takes (a take's file exists only after its download). */
function highestTakeVersion(sqlite: SqliteDb, cardId: string): number {
  let max = 0;
  for (const { request_json } of sqlite.prepare('SELECT request_json FROM take WHERE card_id = ?').all(cardId) as { request_json: string }[]) {
    const rel = (parseJson(request_json) as { relPath?: unknown } | null)?.relPath;
    const m = typeof rel === 'string' ? /sheet(?:_extend)?_v(\d+)\.[a-z0-9]+$/.exec(rel) : null;
    if (m !== null) max = Math.max(max, Number(m[1]));
  }
  return max;
}

/** A reference image attached to a sheet request; the first is the primary one (DL-98 revise). */
export interface SheetReference {
  relPath: string;
  mime: string;
}

/** V14-T18: a look reference, resolved from its imported asset when the attempt is submitted. */
export interface LookAssetReference {
  assetId: string;
}

export interface SheetTakeInput {
  lookId: string;
  prompt?: string | undefined;
  description?: string | undefined;
  modelId?: string | undefined;
  /** DL-98: the take this one revises. */
  parentTakeId?: string | undefined;
  /** DL-98: reference images, the primary first. */
  references?: (SheetReference | LookAssetReference)[] | undefined;
  /** DL-98 (3) extend: the take goes on the look's companion card (created when missing) and `sheet_extend_vNN` files. */
  companion?: boolean | undefined;
  /** V4-T10: `draft` asks for a cheap draft (falls back to `standard` when the model has no `size` param); `final` is a finalized draft. */
  kind?: 'draft' | 'final' | 'standard' | undefined;
  /** V2-T07: skip intent dedupe. */
  force?: boolean | undefined;
}

/** Node-first creation of one sheet take inside the caller's transaction (shared by `sheet.generate` and `sheet.revise`). */
export function createSheetTake(
  ctx: Pick<HandlerCtx, 'engine' | 'now' | 'commandId' | 'client'>,
  project: OpenProject,
  tx: ProjectTx,
  payload: SheetTakeInput,
): { cardId: string; takeIds: string[]; deduped?: true } {
  const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
  const { lookId } = payload;
  const look = loadLook(tx.sqlite, lookId, ctx.now);
  const companion = payload.companion === true;
  // A revise (parent take) only adds a version; the lock changes through `look.lock` with confirm (DL-98 (4)), so it passes a locked look.
  if (!companion && payload.parentTakeId === undefined && look.locked_sheet_asset_id !== null) throw kineError('locked', lockedSheetMessage(lookUse(tx, lookId)), { at: ctx.now });
  const cardOf = (kind: string) =>
    tx.sqlite.prepare('SELECT id, node_id, take_count FROM card WHERE look_id = ? AND kind = ? AND deleted_at IS NULL').get(lookId, kind) as
      | { id: string; node_id: string; take_count: number }
      | undefined;
  const main = cardOf('sheet');
  if (main === undefined) throw kineError('invalid_request', `look ${lookId} has no sheet card`, { at: ctx.now });
  let card = main;
  if (companion) {
    let extra = cardOf('sheet_companion');
    if (extra === undefined) {
      const id = ulid();
      tx.sqlite.prepare("INSERT INTO card (id, node_id, kind, look_id) VALUES (?, ?, 'sheet_companion', ?)").run(id, main.node_id, lookId);
      extra = { id, node_id: main.node_id, take_count: 0 };
      project.events.emit(
        [{ type: 'card.upserted', entityId: id, data: { node_id: main.node_id, kind: 'sheet_companion', look_id: lookId, shot_id: null, selected_take_id: null, current_take_id: null, take_count: 0 } }],
        emitCtx,
      );
    }
    card = extra;
  }
  const manifest = resolveSheetModel(ctx, tx.sqlite, payload.modelId);

  const settings: Record<string, unknown> = {};
  for (const p of manifest.params) if (p.default !== undefined) settings[p.key] = p.default;
  const kind = payload.kind === 'draft' && !manifest.params.some((p) => p.key === 'size') ? 'standard' : (payload.kind ?? 'standard');
  settings['size'] = kind === 'draft' ? SHEET_DRAFT_SIZE : SHEET_SIZE;
  // V14-T18: the look's imported reference images ride after any revise references, within the model's limit (V13-T01 rule).
  const lookRefs = (JSON.parse((tx.sqlite.prepare('SELECT references_json AS j FROM look WHERE id = ?').get(lookId) as { j: string | null }).j ?? '[]') as string[]).map((assetId) => ({ assetId }));
  const references = [...(payload.references ?? []), ...lookRefs];
  const block = evaluateRules(manifest, { modelId: manifest.id, modes: [], params: settings, refs: { images: references.length, videos: 0, audios: 0 } }).find((i) => i.severity === 'block');
  if (block !== undefined) throw kineError('invalid_request', block.message, { at: ctx.now });
  const prompt = payload.prompt ?? defaultSheetPrompt(tx.sqlite, payload.description === undefined ? look : { ...look, description: payload.description });
  const version = companion ? highestTakeVersion(tx.sqlite, card.id) + 1 : Math.max(nextSheetVersion(tx, lookId), highestTakeVersion(tx.sqlite, card.id) + 1);
  const relPath = sheetRelPath({ kind: look.kind, subjectSlug: look.subject_slug, lookSlug: look.look_slug, version, ext: 'png' }).replace(
    /sheet_v(\d+)/,
    companion ? 'sheet_extend_v$1' : 'sheet_v$1',
  );
  const { takeIds, deduped } = createTakes(tx, project, emitCtx, {
    card,
    n: 1,
    kind,
    modelId: manifest.id,
    provider: manifest.provider,
    now: ctx.now,
    force: payload.force,
    ...(payload.parentTakeId === undefined ? { intent: { subject: card.id, prompt, inputs: { settings, references, companion, kind } } } : {}),
    ...(payload.parentTakeId !== undefined ? { parentTakeId: payload.parentTakeId } : {}),
    requestFor: () => ({
      prompt,
      modelId: manifest.id,
      provider: manifest.provider,
      settings,
      relPath,
      assetRole: 'sheet',
      ...(references.length > 0 ? { references } : {}),
    }),
  });
  return { cardId: card.id, takeIds, ...(deduped === true ? { deduped } : {}) };
}

export const command = defineCommand({
  type: 'sheet.generate',
  payload: SheetGeneratePayloadSchema,
  result: SheetGenerateResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const project = openUnlockedProject(ctx);
    const { draft, ...rest } = payload;
    const kind = wantsDraftFor(project.db.sqlite, draft) ? 'draft' : 'standard';
    return project.tx((tx) => createSheetTake(ctx, project, tx, { ...rest, kind }));
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'quote' } as const;
