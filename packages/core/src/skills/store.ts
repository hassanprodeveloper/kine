// Skill store (11 §2): Claude Code skill folders under `<userData>/skills/<name>/`. Pure filesystem + the two
// settings values (`skills.added`, `skills.disabled`) passed in; commands persist the returned state.
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { builtinDir, builtinNames } from './builtin';
import { buildSkillMd, parseSkillMd } from './frontmatter';
import { NAME_RE, skillWarnings, validateSkillFields, type SkillErrorCode } from './validate';

export interface SkillRoots {
  readonly userData: string;
  readonly resources: string;
}
export interface SkillState {
  readonly added: Readonly<Record<string, string>>;
  readonly disabled: readonly string[];
  /** FB4-T05: provenance of skills added from Claude Code (11 §3). */
  /** Absent in callers that only read names (runner, selection); treated as `{}`. */
  readonly imported?: Readonly<Record<string, { readonly from: string; readonly sha256: string }>>;
}
export interface SkillRow {
  name: string;
  description: string;
  instructions: string;
  builtIn: boolean;
  enabled: boolean;
  addedAt: string;
}
export type SkillResult<T> = ({ ok: true; state: SkillState } & T) | { ok: false; code: SkillErrorCode | 'built_in' | 'not_found' };

export const skillsDir = (r: SkillRoots): string => join(r.userData, 'skills');
const userPath = (r: SkillRoots, name: string): string => join(skillsDir(r), name);

function readRow(dir: string, name: string, builtIn: boolean, state: SkillState): SkillRow | null {
  const file = join(dir, name, 'SKILL.md');
  if (!existsSync(file)) return null;
  const parsed = parseSkillMd(readFileSync(file, 'utf8'));
  const mtime = statSync(join(dir, name)).mtime.toISOString();
  return {
    name,
    description: parsed.ok ? (parsed.description ?? '') : '',
    instructions: parsed.ok ? parsed.body : '',
    builtIn,
    enabled: !state.disabled.includes(name),
    addedAt: state.added[name] ?? mtime,
  };
}

/** Newest first by `skills.added` (folder mtime when absent). */
export function listSkills(r: SkillRoots, state: SkillState): SkillRow[] {
  const rows: SkillRow[] = [];
  const ud = skillsDir(r);
  if (existsSync(ud)) {
    for (const e of readdirSync(ud, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const row = readRow(ud, e.name, false, state);
      if (row !== null) rows.push(row);
    }
  }
  const taken = new Set(rows.map((x) => x.name));
  for (const n of builtinNames(r.resources)) {
    if (taken.has(n)) continue;
    const row = readRow(builtinDir(r.resources), n, true, state);
    if (row !== null) rows.push(row);
  }
  return rows.sort((a, b) => (a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : a.name.localeCompare(b.name)));
}

const isBuiltIn = (r: SkillRoots, name: string): boolean => builtinNames(r.resources).includes(name);
const exists = (r: SkillRoots, name: string): boolean => existsSync(userPath(r, name)) || isBuiltIn(r, name);

export async function saveSkill(
  r: SkillRoots,
  state: SkillState,
  p: { name: string; previousName?: string | undefined; description: string; instructions: string },
  now: string,
): Promise<SkillResult<{ name: string; warnings: 'body_long'[] }>> {
  const prev = p.previousName;
  if (isBuiltIn(r, p.name) && prev === p.name) return { ok: false, code: 'built_in' };
  if (prev !== undefined && isBuiltIn(r, prev)) return { ok: false, code: 'built_in' };
  const invalid = validateSkillFields(p);
  if (invalid !== null) return { ok: false, code: invalid };
  const renaming = prev !== undefined && prev !== p.name;
  if ((prev === undefined || renaming) && exists(r, p.name)) return { ok: false, code: 'name_taken' };
  if (prev !== undefined && !existsSync(userPath(r, prev))) return { ok: false, code: 'not_found' };

  let extra = '';
  if (prev !== undefined) {
    const old = parseSkillMd(await readFile(join(userPath(r, prev), 'SKILL.md'), 'utf8').catch(() => ''));
    if (!old.ok) return { ok: false, code: 'frontmatter_yaml' };
    extra = old.extra;
  }
  if (renaming) await rename(userPath(r, prev), userPath(r, p.name));
  await mkdir(userPath(r, p.name), { recursive: true });
  await writeFile(
    join(userPath(r, p.name), 'SKILL.md'),
    buildSkillMd({ name: p.name, description: p.description, extra, body: p.instructions }),
  );

  const added = { ...state.added };
  let disabled = [...state.disabled];
  const imported = { ...(state.imported ?? {}) };
  if (renaming) {
    added[p.name] = added[prev] ?? now;
    delete added[prev];
    const from = state.imported?.[prev];
    if (from !== undefined) {
      delete imported[prev];
      imported[p.name] = from;
    }
    disabled = disabled.map((n) => (n === prev ? p.name : n));
  } else if (prev === undefined) added[p.name] = now;
  return { ok: true, name: p.name, warnings: skillWarnings(p.instructions), state: { added, disabled, imported } };
}

export async function duplicateSkill(r: SkillRoots, state: SkillState, name: string, now: string): Promise<SkillResult<{ name: string }>> {
  const src = existsSync(userPath(r, name)) ? userPath(r, name) : isBuiltIn(r, name) ? join(builtinDir(r.resources), name) : null;
  if (src === null) return { ok: false, code: 'not_found' };
  let copy = `${name.slice(0, 59)}-copy`;
  for (let i = 2; exists(r, copy); i++) copy = `${name.slice(0, 57)}-copy-${i}`;
  if (!NAME_RE.test(copy)) return { ok: false, code: 'name_format' };
  await mkdir(skillsDir(r), { recursive: true });
  await cp(src, userPath(r, copy), { recursive: true });
  const file = join(userPath(r, copy), 'SKILL.md');
  const parsed = parseSkillMd(await readFile(file, 'utf8'));
  if (parsed.ok) await writeFile(file, buildSkillMd({ name: copy, description: parsed.description ?? '', extra: parsed.extra, body: parsed.body }));
  return { ok: true, name: copy, state: { added: { ...state.added, [copy]: now }, disabled: [...state.disabled], imported: { ...(state.imported ?? {}) } } };
}

/** Drops the name from settings; the caller trashes the folder first (`userPath`). */
export function deleteGuard(r: SkillRoots, name: string): 'built_in' | 'not_found' | string {
  if (isBuiltIn(r, name) && !existsSync(userPath(r, name))) return 'built_in';
  if (!existsSync(userPath(r, name))) return 'not_found';
  return userPath(r, name);
}

export function stateAfterDelete(state: SkillState, name: string): SkillState {
  const added = { ...state.added };
  delete added[name];
  const imported = { ...(state.imported ?? {}) };
  delete imported[name];
  return { added, disabled: state.disabled.filter((n) => n !== name), imported };
}

export function setEnabled(r: SkillRoots, state: SkillState, name: string, enabled: boolean): SkillResult<{ name: string }> {
  if (!exists(r, name)) return { ok: false, code: 'not_found' };
  const rest = state.disabled.filter((n) => n !== name);
  return { ok: true, name, state: { added: { ...state.added }, disabled: enabled ? rest : [...rest, name], imported: { ...(state.imported ?? {}) } } };
}

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_FILES = 50;

/** Walks without following links: a link anywhere is unsafe; counts files and bytes against the 11 §4 limits. */
function scanFolder(root: string): 'import_unsafe' | 'import_too_large' | null {
  let files = 0;
  let bytes = 0;
  const stack = [root];
  while (stack.length > 0) {
    const dir = stack.pop() as string;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      const st = lstatSync(full);
      if (st.isSymbolicLink()) return 'import_unsafe';
      if (st.isDirectory()) stack.push(full);
      else if (st.isFile()) {
        files += 1;
        bytes += st.size;
        if (files > IMPORT_MAX_FILES || bytes > IMPORT_MAX_BYTES) return 'import_too_large';
      } else return 'import_unsafe';
    }
  }
  return null;
}

/** Import one skill folder (11 §4): every check first, then one whole copy; a refusal writes nothing. */
export async function importSkill(r: SkillRoots, state: SkillState, src: string, now: string): Promise<SkillResult<{ name: string }>> {
  if (!existsSync(src) || !lstatSync(src).isDirectory()) return { ok: false, code: 'skill_md_missing' };
  const refused = scanFolder(src);
  if (refused !== null) return { ok: false, code: refused };
  const file = join(src, 'SKILL.md');
  if (!existsSync(file)) return { ok: false, code: 'skill_md_missing' };
  const parsed = parseSkillMd(readFileSync(file, 'utf8'));
  if (!parsed.ok) return { ok: false, code: 'frontmatter_yaml' };
  const name = parsed.name ?? basename(src);
  const invalid = validateSkillFields({ name, description: parsed.description ?? '' });
  if (invalid !== null) return { ok: false, code: invalid };
  if (exists(r, name)) return { ok: false, code: 'name_taken' };
  await mkdir(skillsDir(r), { recursive: true });
  await cp(src, userPath(r, name), { recursive: true, errorOnExist: true, force: false });
  return { ok: true, name, state: { added: { ...state.added, [name]: now }, disabled: [...state.disabled], imported: { ...(state.imported ?? {}) } } };
}
