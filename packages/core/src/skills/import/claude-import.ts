// "Add to Kine" (18 §6, DL-137 (5)): copies indexed Claude Code skill folders into the store through the 11 §4 import checks.
// Reads the source folder only; nothing is ever written under it (11 §2).
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import type { AppDb } from '../../app/db';
import { listIndex } from '../index/index';
import { importSkill, skillsDir, type SkillRoots, type SkillState } from '../store';
import type { SkillErrorCode } from '../validate';

export type AddRefusal = SkillErrorCode | 'not_found';
export interface AddFromClaudeResult {
  added: { id: string; name: string }[];
  refused: { id: string; name: string | null; code: AddRefusal }[];
  state: SkillState;
}

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/** The indexed folder must still be the real folder the scan found: a link swapped in since then is refused. */
function stillInPlace(path: string): boolean {
  try {
    return realpathSync(path) === path;
  } catch {
    return false;
  }
}

/** Per id in order; a refusal of one id never stops the others. The caller saves `state` once and emits the index event. */
export async function addFromClaude(
  deps: { db: Pick<AppDb, 'sqlite'>; roots: SkillRoots; state: SkillState; now: string },
  ids: readonly string[],
): Promise<AddFromClaudeResult> {
  const rows = new Map(listIndex(deps.db).map((r) => [r.id, r]));
  const out: AddFromClaudeResult = { added: [], refused: [], state: deps.state };
  for (const id of ids) {
    const row = rows.get(id);
    if (row === undefined) {
      out.refused.push({ id, name: null, code: 'not_found' });
      continue;
    }
    if (!stillInPlace(row.path)) {
      out.refused.push({ id, name: row.name, code: 'import_unsafe' });
      continue;
    }
    const r = await importSkill(deps.roots, out.state, row.path, deps.now);
    if (!r.ok) {
      out.refused.push({ id, name: row.name, code: r.code as AddRefusal });
      continue;
    }
    const copied = sha256(readFileSync(join(skillsDir(deps.roots), r.name, 'SKILL.md')));
    out.state = { ...r.state, imported: { ...(r.state.imported ?? {}), [r.name]: { from: row.path, sha256: copied } } };
    out.added.push({ id, name: r.name });
  }
  return out;
}
