// look.setCrops (V14-T03, PLAN 2.09; 05 §7): store the headshot/front/back boxes of a locked look's sheet. Boxes are fractions
// inside the image (checked by the payload schema). Crop files are made on demand by `media/crops.ts`, once per crop version.
import { LookSetCropsPayloadSchema, LookSetCropsResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'look.setCrops',
  payload: LookSetCropsPayloadSchema,
  result: LookSetCropsResultSchema,
  stream: 'project',
  handle(ctx, { lookId, crops }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT locked_sheet_asset_id AS locked, panel_crops_json AS crops FROM look WHERE id = ?').get(lookId) as
        | { locked: string | null; crops: string | null }
        | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown look ${lookId}`, { at: ctx.now });
      if (row.locked === null) throw kineError('invalid_request', 'Lock the look first: crops are cut from the locked sheet', { at: ctx.now });
      const json = JSON.stringify(crops);
      if (json !== row.crops) {
        tx.sqlite.prepare('UPDATE look SET panel_crops_json = ? WHERE id = ?').run(json, lookId);
        open.events.emit([{ type: 'look.upserted', entityId: lookId, data: { panel_crops: crops } }], {
          ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
          clientId: ctx.client.id,
        });
      }
      return { lookId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
