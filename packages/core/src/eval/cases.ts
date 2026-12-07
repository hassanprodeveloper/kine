// V10-T01: the fixed evaluation cases, one JSON file each under ./cases, validated on load (pattern of director/profiles.ts).
import { EvalCaseSchema, type EvalCase } from './config';

type CaseFile = { default: unknown };

export function buildCases(files: Record<string, CaseFile>): EvalCase[] {
  const out: EvalCase[] = [];
  for (const path of Object.keys(files).sort()) {
    const r = EvalCaseSchema.safeParse(files[path]!.default);
    if (!r.success) throw new Error(`Eval case ${path} is invalid: ${r.error.message}`);
    out.push(r.data);
  }
  return out;
}

export const EVAL_CASES: readonly EvalCase[] = buildCases(import.meta.glob<CaseFile>('./cases/*.json', { eager: true }));
