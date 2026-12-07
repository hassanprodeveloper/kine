// look.update (03 §3, Q-2-26, Q-2-29): only the fields present change; the slug and folder are fixed at creation.
// Panel crops are not "sheet/description" (04 §7), so they stay editable on a locked look. A description edit
// on a locked look that shots use is `locked` here (a name-only edit is fine, 04 §7, Q-2-26); Task 2.08 turns that case into a derived look (`derived: true`).
import { LookUpdatePayloadSchema, LookUpdateResultSchema, type PanelCrops, type VariantKind } from '@kine/schema';
import { lockedUseMessage } from '../../domain/lock';
import { lookUse } from '../../domain/subjects';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { invalidateForLook } from '../../stages/invalidate';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'look.update',
  payload: LookUpdatePayloadSchema,
  result: LookUpdateResultSchema,
  stream: 'project',
  handle(ctx, { lookId, name, description, panelCrops, variantKind }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT name, description, locked_sheet_asset_id AS locked, panel_crops_json AS crops, variant_kind AS kind FROM look WHERE id = ?').get(lookId) as
        | { name: string; description: string; locked: string | null; crops: string | null; kind: string | null }
        | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown look ${lookId}`, { at: ctx.now });
      const patch: { name?: string; description?: string; panel_crops?: PanelCrops; variant_kind?: VariantKind | null } = {};
      if (name !== undefined && name !== row.name) patch.name = name;
      if (description !== undefined && description !== row.description) patch.description = description;
      if (panelCrops !== undefined) {
        // Already validated by the command payload schema.
        if (JSON.stringify(panelCrops) !== row.crops) patch.panel_crops = panelCrops;
      }
      // A label, not description: allowed on a locked, used look (04 §7).
      if (variantKind !== undefined && variantKind !== row.kind) patch.variant_kind = variantKind;
      if (row.locked !== null && patch.description !== undefined) {
        const use = lookUse(tx, lookId);
        if (use.shots + use.scenes > 0) throw kineError('locked', `The look is locked and used by ${lockedUseMessage(use)}`, { at: ctx.now });
      }
      if (Object.keys(patch).length === 0) return { lookId, derived: false };
      tx.sqlite
        .prepare('UPDATE look SET name = ?, description = ?, panel_crops_json = ?, variant_kind = ? WHERE id = ?')
        .run(patch.name ?? row.name, patch.description ?? row.description, patch.panel_crops !== undefined ? JSON.stringify(patch.panel_crops) : row.crops, patch.variant_kind !== undefined ? patch.variant_kind : row.kind, lookId);
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      open.events.emit([{ type: 'look.upserted', entityId: lookId, data: patch }], emitCtx);
      // A description or variant-kind change outdates the shots using the look (DL-109); name and crops do not.
      if ((patch.description !== undefined || patch.variant_kind !== undefined) && ctx.projectId !== undefined)
        invalidateForLook(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, lookId);
      return { lookId, derived: false };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
