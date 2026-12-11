// Graphic lookup, params and preview image. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/graphics/index.ts; animation resolution dropped (E7), preview kept for the sticker panel.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { buildDefaultParamValues, type ParamValues } from './params';
import { graphicsRegistry } from './registry';
import {
  ellipseGraphicDefinition,
  polygonGraphicDefinition,
  rectangleGraphicDefinition,
  registerDefaultGraphics,
  starGraphicDefinition,
} from './definitions';
import { DEFAULT_GRAPHIC_SOURCE_SIZE, type GraphicDefinition, type GraphicInstance } from './types';

const previewUrlCache = new Map<string, string>();

function fallbackPreviewUrl(name: string, size: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><rect width="${size}" height="${size}" rx="${size * 0.2}" fill="white" fill-opacity="0.08"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="white" font-size="${Math.max(12, size * 0.15)}" font-family="sans-serif">${name}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function getGraphicDefinition(definitionId: string): GraphicDefinition {
  registerDefaultGraphics();
  return graphicsRegistry.get(definitionId);
}

export function buildDefaultGraphicInstance(definitionId: string): GraphicInstance {
  return { definitionId, params: buildDefaultParamValues(getGraphicDefinition(definitionId).params) };
}

/** Definition defaults under the given params. */
export function resolveGraphicParams(definition: GraphicDefinition, params?: ParamValues): ParamValues {
  return { ...buildDefaultParamValues(definition.params), ...(params ?? {}) };
}

/** A PNG data URL of the graphic (a panel thumbnail); an SVG placeholder when there is no document. */
export function buildGraphicPreviewUrl(definitionId: string, params?: ParamValues, size = DEFAULT_GRAPHIC_SOURCE_SIZE): string {
  const definition = getGraphicDefinition(definitionId);
  const resolved = resolveGraphicParams(definition, params);
  const key = JSON.stringify({ definitionId, resolved, size });
  const cached = previewUrlCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') return fallbackPreviewUrl(definition.name, size);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return fallbackPreviewUrl(definition.name, size);
  definition.render({ ctx, params: resolved, width: size, height: size });
  const url = canvas.toDataURL('image/png');
  previewUrlCache.set(key, url);
  return url;
}

export { DEFAULT_GRAPHIC_SOURCE_SIZE, ellipseGraphicDefinition, graphicsRegistry, polygonGraphicDefinition, rectangleGraphicDefinition, registerDefaultGraphics, starGraphicDefinition };
export type { GraphicDefinition, GraphicInstance, GraphicRenderContext } from './types';
