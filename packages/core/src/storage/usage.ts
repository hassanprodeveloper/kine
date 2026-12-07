// Disk usage of a project folder by category (10 §11 "Usage"). Walks the files; no database needed.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface Usage {
  categories: { originals: number; imports: number; proxies: number; posters: number; exports: number; tmp: number; backups: number };
  totalBytes: number;
  scenes: Array<{ folderName: string; bytes: number }>;
}

function* walk(dir: string): Generator<{ rel: string[]; bytes: number }> {
  const stack: Array<{ abs: string; rel: string[] }> = [{ abs: dir, rel: [] }];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    let entries;
    try {
      entries = readdirSync(cur.abs, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const abs = join(cur.abs, e.name);
      if (e.isDirectory()) stack.push({ abs, rel: [...cur.rel, e.name] });
      else if (e.isFile()) {
        try {
          yield { rel: [...cur.rel, e.name], bytes: statSync(abs).size };
        } catch {
          /* vanished while walking */
        }
      }
    }
  }
}

export function measureUsage(root: string): Usage {
  const categories = { originals: 0, imports: 0, proxies: 0, posters: 0, exports: 0, tmp: 0, backups: 0 };
  const scenes = new Map<string, number>();
  for (const { rel, bytes } of walk(root)) {
    const top = rel[0]!;
    if (rel.length === 1) {
      if (top.startsWith('project.db.bak-v')) categories.backups += bytes;
      continue;
    }
    if (top === 'imports') categories.imports += bytes;
    else if (top === 'proxies') categories.proxies += bytes;
    else if (top === 'exports') categories.exports += bytes;
    else if (top === 'tmp') categories.tmp += bytes;
    else if (top === 'scenes' || top === 'sheets' || top === 'audio') {
      if (top === 'scenes' && rel.slice(0, -1).join('/').endsWith('keyframes/frames')) categories.posters += bytes;
      else categories.originals += bytes;
    } else continue;
    if (top === 'scenes' && rel.length > 2) scenes.set(rel[1]!, (scenes.get(rel[1]!) ?? 0) + bytes);
  }
  const totalBytes = Object.values(categories).reduce((a, b) => a + b, 0);
  return {
    categories,
    totalBytes,
    scenes: [...scenes].sort(([a], [b]) => (a < b ? -1 : 1)).map(([folderName, bytes]) => ({ folderName, bytes })),
  };
}
