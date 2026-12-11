// Still-image source (A-E6-4): the renderer CSP allows app-media: in img-src but not connect-src, so images load through HTMLImageElement then createImageBitmap.
import { videoUrl } from '../media/url';
import type { ImageBitmapLike } from './draw';

/** The original image: no variant, no ?v= (03 :248). The editor resolver hook, when set, answers first; \`videoUrl\` falls back to the proxy variant, which is swapped for the original. */
export function imageUrl(projectId: string, assetId: string): string {
  const url = videoUrl(projectId, assetId);
  return url.endsWith('?v=proxy') ? `app-media://p/${projectId}/${assetId}` : url;
}

const cache = new Map<string, Promise<ImageBitmapLike | null>>();

export function loadImageBitmap(url: string): Promise<ImageBitmapLike | null> {
  let hit = cache.get(url);
  if (hit === undefined) {
    hit = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    }).then((img) => (img === null ? null : createImageBitmap(img)));
    cache.set(url, hit);
  }
  return hit;
}
