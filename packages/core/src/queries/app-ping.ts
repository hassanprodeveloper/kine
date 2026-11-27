import { AppPingPayloadSchema, AppPingResultSchema } from '@kine/schema';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'app.ping',
  payload: AppPingPayloadSchema,
  result: AppPingResultSchema,
  stream: 'app',
  handle: (ctx) => ({ pong: true as const, at: ctx.now }),
});
