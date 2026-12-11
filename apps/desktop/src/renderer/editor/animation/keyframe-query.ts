// Keyframe lookups for the UI. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/keyframe-query.ts, cut to flat channels.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { getChannelEntries } from './channel-data';
import { getScalarSegmentInterpolation } from './interpolation';
import { isScalarChannel, type AnimationInterpolation, type ElementAnimations } from './types';

export interface ElementKeyframe {
  propertyPath: string;
  id: string;
  time: number;
  value: number | string;
  interpolation: AnimationInterpolation;
}

/** Every key of the element, by time then path. */
export function getElementKeyframes(animations: ElementAnimations | undefined): ElementKeyframe[] {
  const out: ElementKeyframe[] = [];
  for (const [propertyPath, channel] of getChannelEntries(animations)) {
    for (const k of channel.keys) out.push({ propertyPath, id: k.id, time: k.time, value: k.value, interpolation: isScalarChannel(channel) ? getScalarSegmentInterpolation((k as { segmentToNext: 'step' | 'linear' | 'bezier' }).segmentToNext) : 'hold' });
  }
  return out.sort((a, b) => a.time - b.time || (a.propertyPath < b.propertyPath ? -1 : 1));
}

export const hasKeyframesForPath = (animations: ElementAnimations | undefined, path: string): boolean => (animations?.[path]?.keys.length ?? 0) > 0;
export const getKeyframeAtTime = (animations: ElementAnimations | undefined, path: string, time: number): ElementKeyframe | undefined => getElementKeyframes(animations).find((k) => k.propertyPath === path && k.time === time);
export const getKeyframeById = (animations: ElementAnimations | undefined, path: string, id: string): ElementKeyframe | undefined => getElementKeyframes(animations).find((k) => k.propertyPath === path && k.id === id);
