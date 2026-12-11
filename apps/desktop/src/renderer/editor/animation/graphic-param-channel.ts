// Graphic param channels (`params.<key>`). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/graphic-param-channel.ts, cut to numeric params (the schema allows scalar channels only here).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { getChannelValueAtTime } from './interpolation';
import type { ElementAnimations } from './types';

const PREFIX = 'params.';
export const buildGraphicParamPath = (key: string): string => `${PREFIX}${key}`;
export const isGraphicParamPath = (p: string): boolean => /^params\.[^.]+$/.test(p);
export const parseGraphicParamPath = (p: string): string | null => (isGraphicParamPath(p) ? p.slice(PREFIX.length) : null);

/** The params with every numeric one that has a channel replaced by its value at `localTime`. */
export function resolveGraphicParamsAtTime<T extends Record<string, number | string | boolean>>(params: T, animations: ElementAnimations | undefined, localTime: number): T {
  if (animations === undefined) return params;
  const out: Record<string, number | string | boolean> = { ...params };
  for (const [k, v] of Object.entries(params)) {
    const channel = animations[buildGraphicParamPath(k)];
    if (channel !== undefined && typeof v === 'number') out[k] = getChannelValueAtTime(channel, localTime, v);
  }
  return out as T;
}
