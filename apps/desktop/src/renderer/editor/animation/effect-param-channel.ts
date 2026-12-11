// Effect param channels (`effects.<id>.params.intensity`). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/effect-param-channel.ts, cut to the blur intensity (A-E7-9).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorEffect } from '@kine/schema';
import { removeKeyframe } from './keyframes';
import { getChannelValueAtTime } from './interpolation';
import type { ElementAnimations } from './types';

const PREFIX = 'effects.';
const SUFFIX = '.params.';
export const buildEffectParamPath = (effectId: string, paramKey: string): string => `${PREFIX}${effectId}${SUFFIX}${paramKey}`;
export const isEffectParamPath = (p: string): boolean => /^effects\.[^.]+\.params\.[^.]+$/.test(p);

export function parseEffectParamPath(p: string): { effectId: string; paramKey: string } | null {
  const m = /^effects\.([^.]+)\.params\.([^.]+)$/.exec(p);
  return m ? { effectId: m[1]!, paramKey: m[2]! } : null;
}

/** The effects with the intensity of each one that has a channel read at `localTime`. */
export function resolveEffectParamsAtTime(effects: EditorEffect[], animations: ElementAnimations | undefined, localTime: number): EditorEffect[] {
  if (animations === undefined) return effects;
  return effects.map((e) => {
    const channel = animations[buildEffectParamPath(e.id, 'intensity')];
    return channel === undefined ? e : { ...e, params: { ...e.params, intensity: getChannelValueAtTime(channel, localTime, e.params.intensity) } };
  });
}

/** Drop the keys of one effect param (the effect was removed). */
export function removeEffectParamKeyframes(animations: ElementAnimations | undefined, effectId: string): ElementAnimations | undefined {
  let next = animations;
  for (const path of Object.keys(animations ?? {})) {
    if (parseEffectParamPath(path)?.effectId !== effectId) continue;
    for (const k of next?.[path]?.keys ?? []) next = removeKeyframe({ animations: next, path, keyframeId: k.id });
  }
  return next;
}
