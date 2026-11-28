// look.update (03 §3, Q-2-26, Q-2-29): only the fields present change; the slug and folder are fixed at creation.
// Panel crops are not "sheet/description" (04 §7), so they stay editable on a locked look. A description edit
// on a locked look that shots use derives a new unlocked look (`derived: true`, 04 §7, Q-2-26); a name-only edit is in place.
import { LookUpdatePayloadSchema, LookUpdateResultSchema, type PanelCrops } from '@kine/schema';
import { planLookEdit } from '../../domain/lock';
import { createLook, lookUsage } from '../../domain/subjects';
import { KineErrorException, kineError } from '../../errors';
import { ensureSheetFolder } from '../../storage/sheet-path';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'look.update',
  payload: LookUpdatePayloadSchema,
  result: LookUpdateResultSchema,
  stream: 'project',
  handle(ctx, { lookId, name, description, panelCrops }) {
    const open = openUnlockedProject(ctx);
    const outcome = open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT name, description, locked_sheet_asset_id AS locked, panel_crops_json AS crops FROM look WHERE id = ?').get(lookId) as
        | { name: string; description: string; locked: string | null; crops: string | null }
        | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown look ${lookId}`, { at: ctx.now });
      const patch: { name?: string; description?: string; panel_crops?: PanelCrops } = {};
      if (name !== undefined && name !== row.name) patch.name = name;
      if (description !== undefined && description !== row.description) patch.description = description;
      if (panelCrops !== undefined) {
        // Already validated by the command payload schema.
        if (JSON.stringify(panelCrops) !== row.crops) patch.panel_crops = panelCrops;
      }
      const plan = planLookEdit({ locked: row.locked !== null }, row.locked !== null ? lookUsage(tx, lookId) : 0, {
        ...(patch.name !== undefined ? { name: true } : {}),
        ...(patch.description !== undefined ? { description: true } : {}),
      });
      if (plan.kind === 'reject') throw new KineErrorException({ ...plan.error, at: ctx.now });
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      if (plan.kind === 'derive') {
        // Q-2-26: the used, locked look stays as it is; the edit lands in a new unlocked look (04 §7).
        const subjectId = (tx.sqlite.prepare('SELECT subject_id AS s FROM look WHERE id = ?').get(lookId) as { s: string }).s;
        const created = createLook(
          tx,
          { now: ctx.now, emit: (inputs) => open.events.emit(inputs, emitCtx) },
          { subjectId, name: patch.name ?? row.name, description: patch.description ?? row.description, derivedFromLookId: lookId },
        );
        if (patch.panel_crops !== undefined) {
          tx.sqlite.prepare('UPDATE look SET panel_crops_json = ? WHERE id = ?').run(JSON.stringify(patch.panel_crops), created.lookId);
          open.events.emit([{ type: 'look.upserted', entityId: created.lookId, data: { panel_crops: patch.panel_crops } }], emitCtx);
        }
        return { lookId: created.lookId, derived: true, folder: created.sheetFolder };
      }
      if (Object.keys(patch).length === 0) return { lookId, derived: false, folder: undefined };
      tx.sqlite
        .prepare('UPDATE look SET name = ?, description = ?, panel_crops_json = ? WHERE id = ?')
        .run(patch.name ?? row.name, patch.description ?? row.description, patch.panel_crops !== undefined ? JSON.stringify(patch.panel_crops) : row.crops, lookId);
      open.events.emit([{ type: 'look.upserted', entityId: lookId, data: patch }], emitCtx);
      return { lookId, derived: false, folder: undefined };
    });
    if (outcome.folder !== undefined) ensureSheetFolder(open.root, outcome.folder);
    return { lookId: outcome.lookId, derived: outcome.derived };
  },
});
