// take.reviseEstimate (DL-99 (3), DL-17): what a revise costs is what its source take cost: same model and params, so the
// provider-reported usage of the source take is the figure. Nothing is invented: a take without reported usage gives 0.
import { TakeReviseEstimatePayloadSchema, TakeReviseEstimateResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

/** Usage keys that count as credits, in order (seedance reports `total_tokens`, seedream `generated_images`). */
const CREDIT_KEYS = ['credits', 'total_tokens', 'generated_images'] as const;

export const query = defineQuery({
  type: 'take.reviseEstimate',
  payload: TakeReviseEstimatePayloadSchema,
  result: TakeReviseEstimateResultSchema,
  stream: 'project',
  handle(ctx, { fromTakeId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const row = open.db.sqlite.prepare('SELECT model_id, usage_json FROM take WHERE id = ? AND deleted_at IS NULL').get(fromTakeId) as
      | { model_id: string | null; usage_json: string | null }
      | undefined;
    if (row === undefined || row.model_id === null) throw kineError('invalid_request', `unknown take ${fromTakeId}`, { at: ctx.now });
    const usage = row.usage_json === null ? {} : (JSON.parse(row.usage_json) as Record<string, unknown>);
    const key = CREDIT_KEYS.find((k) => typeof usage[k] === 'number');
    const usd = typeof usage['cost_usd'] === 'number' && usage['cost_usd'] >= 0 ? usage['cost_usd'] : undefined;
    return { credits: key === undefined ? 0 : (usage[key] as number), ...(usd !== undefined ? { usd } : {}), modelId: row.model_id };
  },
});
