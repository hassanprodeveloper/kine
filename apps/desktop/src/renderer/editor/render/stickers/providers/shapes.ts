// The shapes sticker provider. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/stickers/providers/shapes.ts: presets are drawn through the graphic definitions; `resolve` returns the definition and params instead of a preview URL; positional arguments.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { buildDefaultGraphicInstance, buildGraphicPreviewUrl, graphicsRegistry, registerDefaultGraphics } from '../../graphics';
import type { ParamValues } from '../../graphics/params';
import { buildStickerId, parseStickerId } from '../sticker-id';
import type { ResolvedSticker, StickerBrowseResult, StickerItem, StickerProvider, StickerSearchResult } from '../types';

const SHAPES_PROVIDER_ID = 'shapes';

interface ShapeGraphicPreset {
  shapeKey: string;
  name: string;
  definitionId: string;
  params?: ParamValues;
}

const LEGACY_SHAPE_PRESETS: Record<string, ShapeGraphicPreset> = {
  square: { shapeKey: 'square', name: 'Square', definitionId: 'rectangle' },
  circle: { shapeKey: 'circle', name: 'Circle', definitionId: 'ellipse' },
  triangle: { shapeKey: 'triangle', name: 'Triangle', definitionId: 'polygon', params: { sides: 3 } },
  hexagon: { shapeKey: 'hexagon', name: 'Hexagon', definitionId: 'polygon', params: { sides: 6 } },
  diamond: { shapeKey: 'diamond', name: 'Diamond', definitionId: 'polygon', params: { sides: 4 } },
  star: { shapeKey: 'star', name: 'Star', definitionId: 'star' },
};

/** One preset per graphic definition (rectangle, ellipse, polygon, star). */
export function getShapePresets(): ShapeGraphicPreset[] {
  registerDefaultGraphics();
  return graphicsRegistry.getAll().map((d) => ({ shapeKey: d.id, name: d.name, definitionId: d.id }));
}

/** Every key a sticker id may carry: the definition presets and the legacy names. */
export function getShapeKeys(): string[] {
  return [...new Set([...getShapePresets().map((p) => p.shapeKey), ...Object.keys(LEGACY_SHAPE_PRESETS)])];
}

function getShapePreset(shapeKey: string): ShapeGraphicPreset | null {
  return getShapePresets().find((p) => p.shapeKey === shapeKey) ?? LEGACY_SHAPE_PRESETS[shapeKey] ?? null;
}

const shapeParams = (preset: ShapeGraphicPreset): ParamValues => ({ ...buildDefaultGraphicInstance(preset.definitionId).params, ...preset.params });

export function parseShapeStickerId(stickerId: string): ShapeGraphicPreset | null {
  try {
    return getShapePreset(parseStickerId(stickerId).providerValue);
  } catch {
    return null;
  }
}

function toStickerItem(preset: ShapeGraphicPreset): StickerItem {
  return {
    id: buildStickerId(SHAPES_PROVIDER_ID, preset.shapeKey),
    provider: SHAPES_PROVIDER_ID,
    name: preset.name,
    previewUrl: buildGraphicPreviewUrl(preset.definitionId, shapeParams(preset)),
    metadata: { definitionId: preset.definitionId, params: preset.params ?? {} },
  };
}

function filterShapesByQuery(query: string): ShapeGraphicPreset[] {
  const q = query.trim().toLowerCase();
  const presets = getShapePresets();
  if (!q) return presets;
  return presets.filter((p) => p.name.toLowerCase().includes(q) || graphicsRegistry.get(p.definitionId).keywords.some((k) => k.toLowerCase().includes(q)));
}

function paginate(shapes: ShapeGraphicPreset[], options?: { page?: number; limit?: number }) {
  const page = Math.max(1, options?.page ?? 1);
  const limit = Math.max(1, options?.limit ?? getShapePresets().length);
  const end = page * limit;
  return { items: shapes.slice(end - limit, end), hasMore: end < shapes.length, total: shapes.length };
}

export const shapesProvider: StickerProvider = {
  id: SHAPES_PROVIDER_ID,
  async search({ query, options }): Promise<StickerSearchResult> {
    const paged = paginate(filterShapesByQuery(query), { page: 1, limit: options?.limit });
    return { items: paged.items.map(toStickerItem), total: paged.total, hasMore: paged.hasMore };
  },
  async browse({ options }): Promise<StickerBrowseResult> {
    const paged = paginate(getShapePresets(), options);
    return { sections: [{ id: 'all', items: paged.items.map(toStickerItem), hasMore: paged.hasMore, layout: 'grid' }] };
  },
  resolve(stickerId): ResolvedSticker | null {
    const preset = parseShapeStickerId(stickerId);
    return preset === null ? null : { definitionId: preset.definitionId, params: shapeParams(preset) };
  },
};
