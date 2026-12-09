// Read-only skill folder walker (spec 18 §6 "Scan"). Uses readdir + lstat only; a link is never opened or followed.
import { createHash } from 'node:crypto';
import fsp from 'node:fs/promises';
import { basename, join, relative } from 'node:path';
import { parseSkillMd } from '../frontmatter.js';
import { validateSkillFields } from '../validate.js';
import type { SkippedEntry } from './types.js';

export const SKILL_MD_MAX_BYTES = 1024 * 1024;

export type SkipWhy = SkippedEntry['why'];
export interface WalkSkip {
  path: string;
  why: SkipWhy;
}
export interface WalkResult {
  /** Absolute skill folders (each holds a `SKILL.md`). */
  dirs: string[];
  skipped: WalkSkip[];
  /** Set when `root` itself could not be listed. */
  rootError: 'missing' | 'denied' | null;
}

function isDenied(e: unknown): boolean {
  const code = (e as NodeJS.ErrnoException | undefined)?.code;
  return code === 'EACCES' || code === 'EPERM';
}

export async function findSkillDirs(root: string, maxDepth: number): Promise<WalkResult> {
  const out: WalkResult = { dirs: [], skipped: [], rootError: null };
  async function visit(dir: string, depth: number): Promise<void> {
    let entries: import('node:fs').Dirent[];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch (e) {
      if (depth === 0) out.rootError = isDenied(e) ? 'denied' : 'missing';
      else if (isDenied(e)) out.skipped.push({ path: dir, why: 'denied' });
      return;
    }
    const md = entries.find((e) => e.name === 'SKILL.md');
    if (md !== undefined) {
      if (md.isSymbolicLink()) out.skipped.push({ path: join(dir, 'SKILL.md'), why: 'symlink' });
      else if (md.isFile()) out.dirs.push(dir);
      return;
    }
    for (const e of entries) {
      const full = join(dir, e.name);
      if (e.isSymbolicLink()) {
        out.skipped.push({ path: full, why: 'symlink' });
        continue;
      }
      if (!e.isDirectory()) continue;
      if (depth + 1 > maxDepth) {
        out.skipped.push({ path: full, why: 'too_deep' });
        continue;
      }
      await visit(full, depth + 1);
    }
  }
  await visit(root, 0);
  return out;
}

export interface SkillFile {
  name: string;
  description: string;
  sha256: string;
  mtime: string;
}

/** Reads one `SKILL.md` once; keeps only name and description (no body leaves). */
export async function readSkill(dir: string): Promise<{ ok: true; skill: SkillFile } | { ok: false; why: SkipWhy }> {
  const file = join(dir, 'SKILL.md');
  try {
    const st = await fsp.lstat(file);
    if (st.isSymbolicLink()) return { ok: false, why: 'symlink' };
    if (st.size > SKILL_MD_MAX_BYTES) return { ok: false, why: 'too_large' };
    const bytes = await fsp.readFile(file);
    const parsed = parseSkillMd(bytes.toString('utf8'));
    if (!parsed.ok) return { ok: false, why: 'invalid' };
    const name = parsed.name ?? basename(dir);
    const description = parsed.description ?? '';
    if (validateSkillFields({ name, description }) !== null) return { ok: false, why: 'invalid' };
    return {
      ok: true,
      skill: { name, description, sha256: createHash('sha256').update(bytes).digest('hex'), mtime: st.mtime.toISOString() },
    };
  } catch (e) {
    return { ok: false, why: isDenied(e) ? 'denied' : 'invalid' };
  }
}

export function relTo(base: string, p: string): string {
  return relative(base, p).split('\\').join('/');
}
