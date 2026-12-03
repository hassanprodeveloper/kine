// Query contracts, one file per namespace (Q-1-50). Each namespace file augments QueryMap
// and registers its runtime schemas with defineQuerySchemas({...}) at module load (Q-1-21).
import type { ContractSchemas } from '../commands/map';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- augmented per namespace (Q-1-21)
export interface QueryMap {}

export const querySchemas: Record<string, ContractSchemas> = {};

export function defineQuerySchemas(defs: Record<string, ContractSchemas>): void {
  for (const [type, def] of Object.entries(defs)) {
    if (type in querySchemas) throw new Error(`duplicate query schema: ${type}`);
    querySchemas[type] = def;
  }
}
