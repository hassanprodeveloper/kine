// V9-T08: named failures and the cheapest rung that usually fixes each. Data lives in the JSON; universal (no profile reads it).
import * as z from 'zod';
import { LADDER_RUNGS, LadderRungSchema, type LadderRung } from '@kine/schema';
import raw from './failure-catalog.json';

const CatalogSchema = z.object({
  entries: z.array(z.object({ key: z.string().min(1), source: z.enum(['review', 'qc']), label: z.string().min(1), defaultRung: LadderRungSchema })),
});

export const FAILURE_CATALOG = CatalogSchema.parse(raw);

const byKey = new Map(FAILURE_CATALOG.entries.map((e) => [e.key, e]));

export const defaultRungFor = (key: string): LadderRung => byKey.get(key)?.defaultRung ?? LADDER_RUNGS[0];
export const labelFor = (key: string): string => byKey.get(key)?.label ?? key;
