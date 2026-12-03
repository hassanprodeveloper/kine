// sheet.generate (03 §3 "→ card.generate", Q-2-45): node-first take creation for a look's `sheet` card. The take, its first
// attempt (`waiting`) and the events commit in one transaction; the committed `attempt.updated` starts the tracker as for
// shots (Q-1-40) and Seedream's sync path finishes it (Q-2-47, 2.05). `n` is 1 per call (DL-16).
import { SheetGeneratePayloadSchema, SheetGenerateResultSchema, SubjectFieldsSchema, type ModelManifest, type SubjectKind } from '@kine/schema';
import { lockedSheetMessage } from '../../domain/lock';
import { lookUse } from '../../domain/subjects';
import { createTakes } from '../../domain/generate-takes';
import { parseStyleBlock, styleBlockText } from '../../domain/style';
import { kineError } from '../../errors';
import type { SqliteDb } from '../../db/sqlite';
import type { ProjectTx } from '../../project/hooks';
import type { OpenProject } from '../../project/service';
import { sheetPrompt } from '../../llm/templates/sheet';
import { nextSheetVersion, sheetRelPath } from '../../storage/sheet-path';
import { ulid } from 'ulid';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';

/** Q-2-17: 16:9, 3,686,400 px, inside Seedream 5.5's 921,600-8,294,400 range (06 §1), so the three-view thirds hold. */
const SHEET_SIZE = '2560x1440';

interface LookRow {
  description: string;
  locked_sheet_asset_id: string | null;
  look_slug: string;
  subject_name: string;
  subject_slug: string;
  kind: SubjectKind;
  fields_json: string;
}

const parseJson = (json: string | null | undefined): unknown => {
  try {
    return json == null ? null : JSON.parse(json);
  } catch {
    return null;
  }
};

/** The look with its subject, or `invalid_request` (Q-1-90). */
export function loadLook(sqlite: SqliteDb, lookId: string, at: number): LookRow {
  const row = sqlite
    .prepare(
      'SELECT l.description, l.locked_sheet_asset_id, l.slug AS look_slug, s.name AS subject_name, s.slug AS subject_slug, s.kind, s.fields_json FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ? AND s.deleted_at IS NULL',
    )
    .get(lookId) as LookRow | undefined;
  if (row === undefined) throw kineError('invalid_request', `unknown look ${lookId}`, { at });
  return row;
}

/** The default sheet prompt of a look: template + the project style block (Q-2-15, Q-2-23). */
export function defaultSheetPrompt(sqlite: SqliteDb, look: LookRow): string {
  const style = sqlite.prepare('SELECT style_json FROM project').get() as { style_json: string | null } | undefined;
  const fields = SubjectFieldsSchema.safeParse(parseJson(look.fields_json));
  return sheetPrompt({
    kind: look.kind,
    subject: { name: look.subject_name, fields: fields.success ? fields.data : {} },
    look: { description: look.description },
    style: styleBlockText(parseStyleBlock(parseJson(style?.style_json)), null),
  });
}

/** payload model, else the project's default image model (02 §3 `settings_json`), else the app default image model. */
export function resolveSheetModel(ctx: Pick<HandlerCtx, 'engine' | 'now'>, sqlite: SqliteDb, requested: string | undefined): ModelManifest {
  const project = sqlite.prepare('SELECT settings_json FROM project').get() as { settings_json: string } | undefined;
  const fromProject = (parseJson(project?.settings_json) as { defaultImageModel?: string | null } | null)?.defaultImageModel;
  const id = requested ?? (fromProject != null && fromProject !== '' ? fromProject : ctx.engine.get('settings').get('defaults').imageModel);
  if (id === null || id === undefined || id === '') throw kineError('invalid_request', 'no image model chosen', { at: ctx.now });
  const manifest = ctx.engine.get('catalog').get(id);
  if (manifest === undefined) throw kineError('model_unavailable', `unknown model ${id}`, { at: ctx.now });
  if (manifest.modality !== 'image') throw kineError('invalid_request', `${manifest.displayName} is not an image model`, { at: ctx.now });
  return manifest;
}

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

export interface SheetTakeInput {
  lookId: string;
  prompt?: string | undefined;
  description?: string | undefined;
  modelId?: string | undefined;
  /** DL-98: the take this one revises. */
  parentTakeId?: string | undefined;
  /** DL-98: reference images, the primary first. */
  references?: SheetReference[] | undefined;
  /** DL-98 (3) extend: the take goes on the look's companion card (created when missing) and `sheet_extend_vNN` files. */
  companion?: boolean | undefined;
}

/** Node-first creation of one sheet take inside the caller's transaction (shared by `sheet.generate` and `sheet.revise`). */
export function createSheetTake(
  ctx: Pick<HandlerCtx, 'engine' | 'now' | 'commandId' | 'client'>,
  project: OpenProject,
  tx: ProjectTx,
  payload: SheetTakeInput,
): { cardId: string; takeIds: string[] } {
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
  settings['size'] = SHEET_SIZE;
  const prompt = payload.prompt ?? defaultSheetPrompt(tx.sqlite, payload.description === undefined ? look : { ...look, description: payload.description });
  const version = companion ? highestTakeVersion(tx.sqlite, card.id) + 1 : Math.max(nextSheetVersion(tx, lookId), highestTakeVersion(tx.sqlite, card.id) + 1);
  const relPath = sheetRelPath({ kind: look.kind, subjectSlug: look.subject_slug, lookSlug: look.look_slug, version, ext: 'png' }).replace(
    /sheet_v(\d+)/,
    companion ? 'sheet_extend_v$1' : 'sheet_v$1',
  );
  const { takeIds } = createTakes(tx, project, emitCtx, {
    card,
    n: 1,
    kind: 'standard',
    modelId: manifest.id,
    provider: manifest.provider,
    now: ctx.now,
    ...(payload.parentTakeId !== undefined ? { parentTakeId: payload.parentTakeId } : {}),
    requestFor: () => ({
      prompt,
      modelId: manifest.id,
      provider: manifest.provider,
      settings,
      relPath,
      assetRole: 'sheet',
      ...(payload.references !== undefined && payload.references.length > 0 ? { references: payload.references } : {}),
    }),
  });
  return { cardId: card.id, takeIds };
}

export const command = defineCommand({
  type: 'sheet.generate',
  payload: SheetGeneratePayloadSchema,
  result: SheetGenerateResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const project = openUnlockedProject(ctx);
    return project.tx((tx) => createSheetTake(ctx, project, tx, payload));
  },
});
