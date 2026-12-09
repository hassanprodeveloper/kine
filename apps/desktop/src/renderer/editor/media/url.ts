// Editor media URLs (A-E1-6): the video plays the proxy, thumbnails fall back to the poster.
import { mediaUrl } from '../../cards/GenerationCard';

/** The editor video resolver hook (pattern `setMediaResolver`): only `R/fixtures/` calls the setter; release builds never do. */
export type EditorMediaResolver = (projectId: string, assetId: string) => string | null;
let resolver: EditorMediaResolver | null = null;
export function setEditorMediaResolver(next: EditorMediaResolver | null): void {
  resolver = next;
}

export const videoUrl = (projectId: string, assetId: string): string => resolver?.(projectId, assetId) ?? mediaUrl(projectId, assetId, 'proxy');
export const posterUrl = (projectId: string, assetId: string): string => mediaUrl(projectId, assetId, 'poster');
