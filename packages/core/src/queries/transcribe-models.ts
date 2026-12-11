// transcribe.models (E8-T01b): manifest sizes and local state. Reads the disk only; never the network.
import { TranscribeModelsPayloadSchema, TranscribeModelsResultSchema, type TranscribeModelsResult } from '@kine/schema';
import { DEFAULT_TRANSCRIBE_MODEL_ID } from '../transcribe/models';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'transcribe.models',
  payload: TranscribeModelsPayloadSchema,
  result: TranscribeModelsResultSchema,
  stream: 'app',
  handle(ctx) {
    return { models: ctx.engine.get('transcribeModels').list() as TranscribeModelsResult['models'], defaultModelId: DEFAULT_TRANSCRIBE_MODEL_ID };
  },
});
