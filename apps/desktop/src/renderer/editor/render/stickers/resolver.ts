// Sticker id to graphic. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/stickers/resolver.ts and providers/index.ts: only the shapes provider is registered (A-E6-6); an unknown provider or key gives null, never a throw.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { shapesProvider } from './providers/shapes';
import { stickersRegistry } from './registry';
import { parseStickerId } from './sticker-id';
import type { ResolvedSticker, StickerProvider } from './types';

export function registerDefaultStickerProviders(): void {
  if (!stickersRegistry.has(shapesProvider.id)) stickersRegistry.register({ key: shapesProvider.id, definition: shapesProvider });
}

export function getStickerProvider(providerId: string): StickerProvider | null {
  registerDefaultStickerProviders();
  return stickersRegistry.has(providerId) ? stickersRegistry.get(providerId) : null;
}

export function resolveSticker(stickerId: string): ResolvedSticker | null {
  try {
    const { providerId } = parseStickerId(stickerId);
    return getStickerProvider(providerId)?.resolve(stickerId) ?? null;
  } catch {
    return null;
  }
}
