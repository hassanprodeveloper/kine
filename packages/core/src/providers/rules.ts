// Rules DSL evaluator (05 §4.3). Pure; used by adapter.validate() and the form.
//   rule fires when `if` holds, then:
//   - `require` not satisfied -> issue
//   - `forbid` satisfied      -> issue
//   - `set` differs from request params -> one issue carrying the values to apply
import type { Cond, ModelManifest, Rule } from '@kine/schema';
import type { GenerationRequest, PreflightIssue } from './types';

const cmp = (
  v: unknown,
  c: { eq?: unknown; in?: unknown[]; gt?: number; lt?: number },
): boolean => {
  const has = c.eq !== undefined || c.in !== undefined || c.gt !== undefined || c.lt !== undefined;
  if (!has) return v !== undefined && v !== null;
  if (c.eq !== undefined && v !== c.eq) return false;
  if (c.in !== undefined && !c.in.includes(v)) return false;
  if (c.gt !== undefined && !(typeof v === 'number' && v > c.gt)) return false;
  if (c.lt !== undefined && !(typeof v === 'number' && v < c.lt)) return false;
  return true;
};

export function evalCond(cond: Cond, req: GenerationRequest): boolean {
  if ('all' in cond) return cond.all.every((c) => evalCond(c, req));
  if ('any' in cond) return cond.any.some((c) => evalCond(c, req));
  if ('not' in cond) return !evalCond(cond.not, req);
  if ('mode' in cond) return req.modes.includes(cond.mode);
  if ('refs' in cond) {
    const n = req.refs[cond.refs];
    if (cond.gt === undefined && cond.eq === undefined) return n > 0;
    return (cond.gt === undefined || n > cond.gt) && (cond.eq === undefined || n === cond.eq);
  }
  const { param, ...rest } = cond;
  return cmp(req.params[param], rest);
}

function evaluateRule(rule: Rule, req: GenerationRequest): PreflightIssue[] {
  if (!evalCond(rule.if, req)) return [];
  const issue = (extra: Partial<PreflightIssue> = {}): PreflightIssue => ({
    ruleId: rule.id,
    severity: rule.severity,
    message: rule.message,
    ...extra,
  });
  const out: PreflightIssue[] = [];
  if (rule.require && !evalCond(rule.require, req)) out.push(issue());
  if (rule.forbid && evalCond(rule.forbid, req)) out.push(issue());
  if (rule.set) {
    const changed = Object.entries(rule.set).filter(([k, v]) => req.params[k] !== v);
    if (changed.length > 0) out.push(issue({ set: Object.fromEntries(changed) }));
  }
  return out;
}

export function evaluateRules(manifest: ModelManifest, req: GenerationRequest): PreflightIssue[] {
  return manifest.rules.flatMap((r) => evaluateRule(r, req));
}

/** Request built from manifest defaults (text-only, no refs); used by self-consistency checks. */
export function defaultRequest(manifest: ModelManifest): GenerationRequest {
  return {
    modelId: manifest.id,
    modes: [],
    params: Object.fromEntries(manifest.params.map((p) => [p.key, p.default])),
    refs: { images: 0, videos: 0, audios: 0 },
  };
}
