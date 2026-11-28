// Sheet file paths (10 §3 "Sheet", Q-2-14): `sheets/{kind}s/{subject}/{look}/sheet_v{NN}.{ext}`. Slugs are fixed at
// creation (folders named once, 10 §1); the version is 1 + the highest `sheet_vNN` among the look's sheet assets.
import { mkdirSync } from 'node:fs';
import type { SubjectKind } from '@kine/schema';
import { kineError } from '../errors';
import type { ProjectTx } from '../project/hooks';
import { resolveInside } from './paths';

export interface SheetFolderInput {
  kind: SubjectKind;
  subjectSlug: string;
  lookSlug: string;
}

export interface SheetPathInput extends SheetFolderInput {
  version: number;
  ext: string;
}

/** `sheets/characters/ali/jacket` */
export const sheetFolderRel = (i: SheetFolderInput): string => `sheets/${i.kind}s/${i.subjectSlug}/${i.lookSlug}`;

/** `sheets/characters/ali/jacket/sheet_v03.png` */
export const sheetRelPath = (i: SheetPathInput): string =>
  `${sheetFolderRel(i)}/sheet_v${String(i.version).padStart(2, '0')}.${i.ext}`;

/** The next free sheet version of a look (Q-2-14): counts assets of every state, so a failed download never reuses a name. */
export function nextSheetVersion(tx: ProjectTx, lookId: string): number {
  const row = tx.sqlite
    .prepare('SELECT l.slug AS look_slug, s.slug AS subject_slug, s.kind AS kind FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ?')
    .get(lookId) as { look_slug: string; subject_slug: string; kind: SubjectKind } | undefined;
  if (row === undefined) throw kineError('invalid_request', `unknown look ${lookId}`);
  const prefix = `${sheetFolderRel({ kind: row.kind, subjectSlug: row.subject_slug, lookSlug: row.look_slug })}/`;
  const paths = tx.sqlite
    .prepare("SELECT rel_path FROM asset WHERE role = 'sheet' AND substr(rel_path, 1, ?) = ?")
    .all(prefix.length, prefix) as { rel_path: string }[];
  let max = 0;
  for (const { rel_path } of paths) {
    const m = /^sheet_v(\d+)\.[a-z0-9]+$/.exec(rel_path.slice(prefix.length));
    if (m !== null) max = Math.max(max, Number(m[1]));
  }
  return max + 1;
}

/** Creates a sheet folder after the creating transaction committed (Q-2-14); contained in the project root (12 §7). */
export function ensureSheetFolder(root: string, rel: string): void {
  mkdirSync(resolveInside(root, rel), { recursive: true });
}
