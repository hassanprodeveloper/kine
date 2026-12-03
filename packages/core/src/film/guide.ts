// Film guide files (DL-97 (4)): `context/guide.md` + `context/guide-history/NNN.md` + a `guide_rev` row,
// written like film.md (atomic files; the row in the caller's transaction).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ulid } from 'ulid';
import type { ProjectTx } from '../project/hooks';
import { writeTextAtomic } from '../storage/atomic';

export const GUIDE_REL_PATH = 'context/guide.md';
export type GuideSource = 'template' | 'llm' | 'user';

const historyRelPath = (rev: number): string => `context/guide-history/${String(rev).padStart(3, '0')}.md`;

/** Writes one revision inside an open transaction; a rollback leaves no `guide_rev` row. */
export function writeGuideIn(tx: ProjectTx, root: string, markdown: string, source: GuideSource, now: number): { rev: number; relPath: string } {
  const n = (tx.sqlite.prepare('SELECT COUNT(*) AS n FROM guide_rev').get() as { n: number }).n;
  const rev = n + 1;
  const relPath = historyRelPath(rev);
  writeTextAtomic(root, relPath, markdown);
  writeTextAtomic(root, GUIDE_REL_PATH, markdown);
  tx.sqlite.prepare('INSERT INTO guide_rev (id, rel_path, source, created_at) VALUES (?,?,?,?)').run(ulid(), relPath, source, now);
  return { rev, relPath };
}

export function writeGuide(project: { root: string; tx<T>(fn: (tx: ProjectTx) => T): T }, markdown: string, source: GuideSource, now: number = Date.now()): { rev: number; relPath: string } {
  return project.tx((tx) => writeGuideIn(tx, project.root, markdown, source, now));
}

export function readGuide(project: { root: string }): string | undefined {
  try {
    return readFileSync(join(project.root, GUIDE_REL_PATH), 'utf8');
  } catch {
    return undefined;
  }
}
