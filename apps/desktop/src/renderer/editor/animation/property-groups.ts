// Linked properties (scale x and y). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/property-groups.ts with the Kine paths.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { getKeyframeAtTime, type ElementKeyframe } from './keyframe-query';
import type { ElementAnimations } from './types';

export const ANIMATION_PROPERTY_GROUPS = { 'transform.scale': ['transform.scaleX', 'transform.scaleY'] } as const;
export type AnimationPropertyGroup = keyof typeof ANIMATION_PROPERTY_GROUPS;

export const getGroupKeyframesAtTime = (animations: ElementAnimations | undefined, group: AnimationPropertyGroup, time: number): ElementKeyframe[] =>
  ANIMATION_PROPERTY_GROUPS[group].flatMap((p) => getKeyframeAtTime(animations, p, time) ?? []);

export const hasGroupKeyframeAtTime = (animations: ElementAnimations | undefined, group: AnimationPropertyGroup, time: number): boolean => getGroupKeyframesAtTime(animations, group, time).length > 0;
