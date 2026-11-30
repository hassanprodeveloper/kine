// Placeholder media for live-seeded fixtures (PLAN §3 rule 8, S2-T11a). Headless Chromium on the fixture server cannot load
// `app-media://`, so the live fixture serves the reference's own placeholders as the media: a sheet silhouette
// (scene-data.ts `PlaceholderImage`, filled with the `--surface-hover` token) or a poster (a flat colour and a shade band,
// canvas-data.ts `POSTER`, `POSTER_SHADE`). `LiveFixture` is the only caller of `installMedia`.
import { setMediaResolver } from '../../cards/GenerationCard';
import type { PlaceholderImage } from '../scene-data';

/** What a seeded asset id is served as. */
export type MediaSpec = { kind: 'sheet'; image: PlaceholderImage } | { kind: 'poster'; color: string; shade: string };

/** `LiveSeed.media`: asset id -> its placeholder. */
export type SeedMedia = Record<string, MediaSpec>;

const svgUrl = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** The silhouette at its drawn size; `fill` is the computed `--surface-hover` (no colour is typed here). */
export function sheetSvg(image: PlaceholderImage, fill: string): string {
  const shapes = image.shapes
    .map((s) => (s.kind === 'circle' ? `<circle cx="${s.x}" cy="${s.y}" r="${s.r}"/>` : `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="${s.rx}"/>`))
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${image.viewBox}" width="${image.width}" height="${image.height}"><g fill="${fill}">${shapes}</g></svg>`;
}

/** The poster: a flat colour with the shade band over its lower 34% (canvas-data.ts `POSTER_SHADE`). */
export function posterSvg(color: string, shade: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none" width="100%" height="100%"><rect width="100" height="100" fill="${color}"/><rect y="66" width="100" height="34" fill="${shade}"/></svg>`;
}

/** The computed `--surface-hover` of `:root` (the sheet placeholder's fill in the reference), read in the theme rendered now. */
const surfaceHover = (): string => getComputedStyle(document.documentElement).getPropertyValue('--surface-hover').trim();

/**
 * Calls `onChange` whenever `data-theme` on `root` changes. The theme is applied after the fixture mounts (`initTheme` follows
 * the OS, headless Chromium is light; `shot.mjs` and `measure-regions` then set `data-theme="dark"`), so the token read at
 * mount can be the other theme's value: the fill is read again, from the token, once the theme is the rendered one.
 */
export function watchTheme(root: HTMLElement, onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

/** The `data:` URL of every seeded asset. */
export function mediaUrls(media: SeedMedia, fill: string = surfaceHover()): Record<string, string> {
  return Object.fromEntries(Object.entries(media).map(([id, m]) => [id, svgUrl(m.kind === 'sheet' ? sheetSvg(m.image, fill) : posterSvg(m.color, m.shade))]));
}

/** Decodes every URL (a `data:` image decodes asynchronously and `shot.mjs` does not wait for it); a failure is not fatal. */
export async function decodeAll(urls: readonly string[]): Promise<void> {
  await Promise.all(
    urls.map(async (url) => {
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
      } catch {
        // The screen still mounts; measure-regions --live reports an image that is not complete.
      }
    }),
  );
}

/** Decodes the seed's media, then installs the one resolver that `imageUrl` and the poster `mediaUrl` consult. */
export async function installMedia(media: SeedMedia | undefined): Promise<void> {
  if (media === undefined || Object.keys(media).length === 0) return;
  const urls = mediaUrls(media);
  await decodeAll(Object.values(urls));
  setMediaResolver((_projectId, assetId, kind) => {
    const spec = media[assetId];
    if (spec === undefined || (kind === 'poster') !== (spec.kind === 'poster')) return null;
    return urls[assetId] ?? null;
  });
}
