// Sheet prompt helpers (PL-33): the look row, its default prompt and the model a sheet would use.
import { SubjectFieldsSchema, type ModelManifest, type SubjectKind } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import type { HandlerCtx } from '../commands/define';
import { kineError } from '../errors';
import { sheetPrompt } from '../llm/templates/sheet';
import { parseStyleBlock, styleBlockText, styleLockText } from './style';
import { stylePolicyOf } from './style-policy';
import { parseStyleLockJson } from '@kine/schema';

export interface LookRow {
  description: string;
  locked_sheet_asset_id: string | null;
  look_slug: string;
  subject_name: string;
  subject_slug: string;
  kind: SubjectKind;
  fields_json: string;
}

export const parseJson = (json: string | null | undefined): unknown => {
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

/** The style block then the lock line, or null when `style_policy.inAssetImages` is off or neither is set (DL-104 (1)(2)). */
export function sheetStyleText(sqlite: SqliteDb): string | null {
  if (!stylePolicyOf(sqlite).inAssetImages) return null;
  const row = sqlite.prepare('SELECT style_json, style_lock_json FROM project').get() as { style_json: string | null; style_lock_json: string | null } | undefined;
  const parts = [styleBlockText(parseStyleBlock(parseJson(row?.style_json)), null), styleLockText(parseStyleLockJson(row?.style_lock_json ?? null))].filter((p): p is string => p !== null);
  return parts.length === 0 ? null : parts.join(' ');
}

/** The default sheet prompt of a look: template + the project style block and lock line when the policy allows (Q-2-15, DL-104). */
export function defaultSheetPrompt(sqlite: SqliteDb, look: LookRow): string {
  const fields = SubjectFieldsSchema.safeParse(parseJson(look.fields_json));
  return sheetPrompt({
    kind: look.kind,
    subject: { name: look.subject_name, fields: fields.success ? fields.data : {} },
    look: { description: look.description },
    style: sheetStyleText(sqlite),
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
