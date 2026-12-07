// Operation metadata (03 §"Operation metadata and readiness", DL-109): the static declaration every command file exports as `meta`.
import * as z from 'zod';

export const RiskClassSchema = z.enum(['safe', 'spend', 'lock', 'destructive']);
export type RiskClass = z.infer<typeof RiskClassSchema>;

export const OperationMetaSchema = z
  .object({
    riskClass: RiskClassSchema,
    requiresApproval: z.boolean(),
    reversible: z.boolean(),
    spend: z.enum(['none', 'quote']),
  })
  .strict();
export type OperationMeta = z.infer<typeof OperationMetaSchema>;
