import { TranscribeCancelDownloadCommandPayloadSchema, TranscribeCancelDownloadCommandResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'transcribe.cancelDownload',
  payload: TranscribeCancelDownloadCommandPayloadSchema,
  result: TranscribeCancelDownloadCommandResultSchema,
  stream: 'app',
  handle(ctx, { modelId }) {
    return ctx.engine.get('transcribeModels').cancel(modelId);
  },
});

// The user's consent is the size dialog (E8-T01d, A-E8-2); no approval step here.
export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
