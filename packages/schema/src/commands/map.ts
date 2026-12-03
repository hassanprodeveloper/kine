// Command contracts, one file per namespace (Q-1-50). Each namespace file augments CommandMap:
//   declare module './map' { interface CommandMap { 'llm.detect': { payload: …; result: … } } }
// and registers its runtime schemas with defineCommandSchemas({...}) at module load (Q-1-21).
import type * as z from 'zod';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- augmented per namespace (Q-1-21)
export interface CommandMap {}

export interface ContractSchemas {
  payload: z.ZodType;
  result: z.ZodType;
}

export const commandSchemas: Record<string, ContractSchemas> = {};

export function defineCommandSchemas(defs: Record<string, ContractSchemas>): void {
  for (const [type, def] of Object.entries(defs)) {
    if (type in commandSchemas) throw new Error(`duplicate command schema: ${type}`);
    commandSchemas[type] = def;
  }
}
