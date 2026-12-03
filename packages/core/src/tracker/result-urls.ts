// In-memory registry of provider result URLs (07 §9 "Kept in memory only (never DB, events or logs)", Q-2-25).
// Keyed by the output asset id; an entry is dropped at its expiry (24 h), when its project closes, or when the engine restarts.
// Consumers: identity registration (2.11) needs the live Seedream URL; without one it fails fast.
const urls = new Map<string, { url: string; expiresAt: number; projectId: string | undefined }>();

/** Remembers `url` for `assetId` until `expiresAt` (epoch ms). An URL that is already expired is not kept. `projectId` lets project close drop it. */
export function rememberResultUrl(assetId: string, url: string, expiresAt: number, now: number = Date.now(), projectId?: string): void {
  for (const [id, e] of urls) if (e.expiresAt <= now) urls.delete(id);
  if (expiresAt <= now) {
    urls.delete(assetId);
    return;
  }
  urls.set(assetId, { url, expiresAt, projectId });
}

/** The live URL for `assetId`, or null when none was remembered, it expired, or the engine restarted. */
export function getResultUrl(assetId: string, now: number = Date.now()): string | null {
  const e = urls.get(assetId);
  if (e === undefined) return null;
  if (e.expiresAt <= now) {
    urls.delete(assetId);
    return null;
  }
  return e.url;
}

export function resultUrlCount(): number {
  return urls.size;
}

/** Drops every URL remembered for `projectId` (project close, Q-2-73); without an id, drops all (tests). */
export function clearResultUrls(projectId?: string): void {
  if (projectId === undefined) urls.clear();
  else for (const [id, e] of urls) if (e.projectId === projectId) urls.delete(id);
}
