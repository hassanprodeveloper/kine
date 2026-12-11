// Animatable path checks. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/path.ts with the Kine path names (A-E7-9).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { isEffectParamPath } from './effect-param-channel';
import { isGraphicParamPath } from './graphic-param-channel';
import { ANIMATION_PROPERTY_PATHS, isColorPath, type AnimationPropertyPath } from './types';

const PROPERTY = new Set<string>(ANIMATION_PROPERTY_PATHS);

export const isAnimationPropertyPath = (p: string): p is AnimationPropertyPath => PROPERTY.has(p);
export { isColorPath };
export const isAnimationPath = (p: string): boolean => isAnimationPropertyPath(p) || isGraphicParamPath(p) || isEffectParamPath(p);
