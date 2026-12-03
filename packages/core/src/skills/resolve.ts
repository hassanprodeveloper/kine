// Run-time resolution of a saved selection (11 §5): missing and disabled names are dropped, the rest keep list order.
import { createHash } from 'node:crypto';
import type { SkillRow } from './store';

export interface ResolvedSkill {
  name: string;
  body: string;
  sha256: string;
}

export function resolveSkills(rows: readonly SkillRow[], names: readonly string[]): ResolvedSkill[] {
  const byName = new Map(rows.map((r) => [r.name, r]));
  const out: ResolvedSkill[] = [];
  const seen = new Set<string>();
  for (const name of names) {
    const row = byName.get(name);
    if (row === undefined || !row.enabled || seen.has(name)) continue;
    seen.add(name);
    out.push({ name, body: row.instructions, sha256: createHash('sha256').update(row.instructions).digest('hex') });
  }
  return out;
}

/** `llm_run.skills_json` (08 §10): name + sha256, in order; `null` when the run had no skills. */
export const skillsJson = (skills: readonly ResolvedSkill[]): string | null =>
  skills.length === 0 ? null : JSON.stringify(skills.map(({ name, sha256 }) => ({ name, sha256 })));
