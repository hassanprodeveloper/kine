// `media.resolve` (Q-1-29, 03 §7, 12 §7): asset id -> absolute file + mime for the `app-media://` handler in
// main. Only ready assets resolve; the file must lie inside the project root (realpath, no symlink escape).
// Ids are looked up as parameters / Map keys, never as object properties (`constructor`, `__proto__`).
import { realpathSync } from 'node:fs';
import { extname } from 'node:path';
import { KineErrorException, kineError } from '../errors';
import type { OpenProject, ProjectService } from '../project/service';
import { resolveInside } from '../storage/paths';

export const MEDIA_LRU_SIZE = 10_000;

export interface MediaFile {
  absPath: string;
  mime: string;
}

export interface MediaResolver {
  /**
   * `null` = unknown / not ready / not available (404). Throws `permission_denied` when the file
   * would be outside the project root (403). `variant`: `proxy | poster | original | default`.
   */
  resolve(projectId: string, assetId: string, variant: string): MediaFile | null;
  dispose(): void;
}

interface AssetRow {
  id: string;
  kind: string;
  rel_path: string;
  state: string;
  mime: string | null;
}

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

const mimeOf = (row: AssetRow): string => row.mime ?? MIME_BY_EXT[extname(row.rel_path).toLowerCase()] ?? 'application/octet-stream';

const SEP = '\u0000';

export function createMediaResolver(deps: { projects: Pick<ProjectService, 'current' | 'onClosed'>; lruSize?: number }): MediaResolver {
  const limit = deps.lruSize ?? MEDIA_LRU_SIZE;
  const cache = new Map<string, MediaFile>();
  // Per project: the open handle we subscribed to (a reopen is a new object) and its unsubscribe.
  const watched = new Map<string, { open: OpenProject; off: () => void }>();

  const dropProject = (projectId: string): void => {
    const prefix = projectId + SEP;
    for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k);
  };
  const unwatch = (projectId: string): void => {
    watched.get(projectId)?.off();
    watched.delete(projectId);
    dropProject(projectId);
  };
  const offClosed = deps.projects.onClosed(unwatch);

  const watch = (open: OpenProject): void => {
    const cur = watched.get(open.id);
    if (cur?.open === open) return;
    unwatch(open.id);
    // Any asset change (state, a new proxy/poster child) can change what an id resolves to: drop the project.
    watched.set(open.id, { open, off: open.events.on('asset.updated', () => dropProject(open.id)) });
  };

  const readyRow = (open: OpenProject, id: string): AssetRow | null =>
    (open.db.sqlite.prepare('SELECT id, kind, rel_path, state, mime FROM asset WHERE id = ?').get(id) as AssetRow | undefined) ?? null;

  const child = (open: OpenProject, parentId: string, role: 'proxy' | 'poster'): AssetRow | null =>
    (open.db.sqlite
      .prepare("SELECT id, kind, rel_path, state, mime FROM asset WHERE parent_asset_id = ? AND role = ? AND state = 'ready' ORDER BY created_at DESC, id DESC LIMIT 1")
      .get(parentId, role) as AssetRow | undefined) ?? null;

  const pick = (open: OpenProject, base: AssetRow, variant: string): AssetRow | null => {
    // A base that is not ready serves no variant, whatever its children are (e.g. a deleted original).
    if (base.state !== 'ready') return null;
    const original = base;
    switch (variant) {
      case 'original':
        return original;
      case 'poster':
        return child(open, base.id, 'poster');
      case 'proxy':
        return child(open, base.id, 'proxy') ?? original; // DL-31: no proxy -> the original plays
      case 'default':
        return base.kind === 'video' ? (child(open, base.id, 'proxy') ?? original) : original;
      default:
        return null;
    }
  };

  const toFile = (open: OpenProject, row: AssetRow): MediaFile | null => {
    let abs: string;
    try {
      abs = resolveInside(open.root, row.rel_path);
    } catch (e) {
      // Only an escape is forbidden (403); an empty/NUL path or a missing root is just unavailable (404).
      if (e instanceof KineErrorException && (e.message.startsWith('path is outside the project folder') || e.message.startsWith('absolute path not allowed'))) {
        throw kineError('permission_denied', 'media is outside the project folder');
      }
      return null;
    }
    let real = abs;
    try {
      real = realpathSync(abs);
    } catch (e) {
      // Missing file: keep the in-root path, main answers 404 on open. Anything else is unavailable.
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') return null;
    }
    return { absPath: real, mime: mimeOf(row) };
  };

  return {
    resolve(projectId, assetId, variant) {
      const open = deps.projects.current(projectId);
      if (open === undefined) return null;
      watch(open);
      const key = [projectId, assetId, variant].join(SEP);
      const hit = cache.get(key);
      if (hit !== undefined) {
        cache.delete(key);
        cache.set(key, hit);
        return hit;
      }
      const base = readyRow(open, assetId);
      if (base === null) return null;
      const row = pick(open, base, variant);
      if (row === null) return null;
      const file = toFile(open, row);
      if (file === null) return null;
      cache.set(key, file);
      if (cache.size > limit) cache.delete(cache.keys().next().value as string);
      return file;
    },
    dispose() {
      offClosed();
      for (const id of [...watched.keys()]) unwatch(id);
      cache.clear();
    },
  };
}
