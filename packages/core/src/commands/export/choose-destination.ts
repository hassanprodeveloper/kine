// export.chooseDestination (03 §3, DL-101 (1)(2)): the engine asks the host to open the folder picker, starting at the
// remembered `lastExportDir`; a pick is stored, a cancel returns null and keeps the setting.
import { ExportChooseDestinationPayloadSchema, ExportChooseDestinationResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'export.chooseDestination',
  payload: ExportChooseDestinationPayloadSchema,
  result: ExportChooseDestinationResultSchema,
  stream: 'app',
  async handle(ctx) {
    const settings = ctx.engine.get('settings');
    const { path } = await ctx.engine.get('hostRpc').call('dialog.chooseExportFolder', { defaultPath: settings.get('lastExportDir') });
    if (path !== null) settings.set('lastExportDir', path);
    return { path };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
