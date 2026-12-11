// Sticker provider contract. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/stickers/types.ts; categories dropped, and `resolve` returns the graphic to draw (A-E6-6) instead of an image URL.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { ParamValues } from '../graphics/params';

export interface StickerItem {
  id: string;
  provider: string;
  name: string;
  previewUrl: string;
  metadata: Record<string, unknown>;
}
export interface StickerSearchResult {
  items: StickerItem[];
  total: number;
  hasMore: boolean;
}
export interface StickerBrowseSection {
  id: string;
  title?: string;
  items: StickerItem[];
  hasMore?: boolean;
  layout?: 'grid' | 'row';
}
export interface StickerBrowseResult {
  sections: StickerBrowseSection[];
}
export interface StickerProviderSearchOptions {
  limit?: number;
}
export interface StickerProviderBrowseOptions {
  page?: number;
  limit?: number;
}

/** What a sticker draws: a graphic definition with fixed params. */
export interface ResolvedSticker {
  definitionId: string;
  params: ParamValues;
}

export interface StickerProvider {
  id: string;
  search(args: { query: string; options?: StickerProviderSearchOptions }): Promise<StickerSearchResult>;
  browse(args: { options?: StickerProviderBrowseOptions }): Promise<StickerBrowseResult>;
  /** null when the provider does not know the key. */
  resolve(stickerId: string): ResolvedSticker | null;
}
