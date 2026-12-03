// spend.summary (03 §4, DL-17): sums provider-reported `take.usage_json`. Cost is read only from `cost_<currency>` keys the
// provider returned; nothing is estimated and currencies are never added together.
import { SpendSummaryPayloadSchema, SpendSummaryResultSchema, type SpendSummaryResult } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

const UNITS = ['tokens', 'images', 'seconds'] as const;
const FROM = 'FROM take t JOIN card c ON c.id = t.card_id JOIN node n ON n.id = c.node_id WHERE t.deleted_at IS NULL';

export const query = defineQuery({
  type: 'spend.summary',
  payload: SpendSummaryPayloadSchema,
  result: SpendSummaryResultSchema,
  stream: 'project',
  handle(ctx, { scope, id }): SpendSummaryResult {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const where = scope === 'take' ? ' AND t.id = ?' : scope === 'scene' ? ' AND n.canvas = ?' : '';
    const args = scope === 'take' ? [id] : scope === 'scene' ? [`scene:${id}`] : [];
    const rows = open.db.sqlite.prepare(`SELECT t.usage_json ${FROM}${where}`).all(...args) as { usage_json: string | null }[];

    const units: Record<string, number> = {};
    const costs = new Map<string, number>();
    let without = 0;
    for (const r of rows) {
      let usage: unknown = null;
      try {
        usage = r.usage_json === null ? null : JSON.parse(r.usage_json);
      } catch {
        // unreadable usage counts as none
      }
      let any = false;
      if (typeof usage === 'object' && usage !== null) {
        for (const [k, v] of Object.entries(usage)) {
          if (typeof v !== 'number' || !Number.isFinite(v)) continue;
          if ((UNITS as readonly string[]).includes(k)) units[k] = (units[k] ?? 0) + v;
          else if (k.startsWith('cost_') && k.length > 5) costs.set(k.slice(5).toUpperCase(), (costs.get(k.slice(5).toUpperCase()) ?? 0) + v);
          else continue;
          any = true;
        }
      }
      if (!any) without += 1;
    }
    return { units, costs: [...costs].map(([currency, amount]) => ({ currency, amount })), takesCounted: rows.length - without, takesWithoutUsage: without };
  },
});
