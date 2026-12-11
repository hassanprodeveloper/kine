// Keyframe animation (E7-T04a): channels, interpolation, edits and the animated values of an element.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
export * from './types';
export { getChannelValueAtTime, valueAt, getDiscreteChannelValueAtTime, getScalarChannelValueAtTime, getScalarSegmentInterpolation, normalizeChannel } from './interpolation';
export { upsertKeyframe, removeKeyframe, retimeKeyframe, setKeyframeInterpolation, splitAnimationsAtTime, clampAnimationsToDuration, shiftAnimations, cloneAnimations, getChannel } from './keyframes';
export { resolveAnimated, setAnimatedProperty, getElementLocalTime, resolveAnimationPathValueAtTime, getBaseValue, type AnimatableElement, type AnimatedValues } from './resolve';
export { getElementKeyframes, getKeyframeAtTime, getKeyframeById, hasKeyframesForPath, type ElementKeyframe } from './keyframe-query';
export { buildGraphicParamPath, isGraphicParamPath, parseGraphicParamPath, resolveGraphicParamsAtTime } from './graphic-param-channel';
export { buildEffectParamPath, isEffectParamPath, parseEffectParamPath, removeEffectParamKeyframes, resolveEffectParamsAtTime } from './effect-param-channel';
export { getGroupKeyframesAtTime, hasGroupKeyframeAtTime } from './property-groups';
export { isAnimationPath, isAnimationPropertyPath } from './path';
export { resolveOpacityAtTime, resolveNumberAtTime, resolveColorAtTime } from './values';
