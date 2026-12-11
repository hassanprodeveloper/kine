import { TranscribeDownloadModelCommandPayloadSchema, TranscribeDownloadModelCommandResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'transcribe.downloadModel',
  payload: TranscribeDownloadModelCommandPayloadSchema,
  result: TranscribeDownloadModelCommandResultSchema,
  stream: 'app',
  handle(ctx, { modelId }) {
    return ctx.engine.get('transcribeModels').download(modelId);
  },
});

// The user's consent is the size dialog (E8-T01d, A-E8-2); no approval step here.
export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
