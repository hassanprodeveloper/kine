// Keyframe channel types. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/types.ts: the Kine paths (A-E7-9), flat channels only (the document schema has no composite channels), `volume` dropped (A-E7-10). Shapes are the schema's.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorAnimations, EditorDiscreteChannel, EditorScalarChannel } from '@kine/schema';

export type ElementAnimations = EditorAnimations;
export type ScalarChannel = EditorScalarChannel;
export type DiscreteChannel = EditorDiscreteChannel;
export type AnimationChannel = ScalarChannel | DiscreteChannel;
export type ScalarKey = ScalarChannel['keys'][number];
export type DiscreteKey = DiscreteChannel['keys'][number];
export type ScalarSegmentType = ScalarKey['segmentToNext'];
export type TangentMode = ScalarKey['tangentMode'];
export type CurveHandle = NonNullable<ScalarKey['leftHandle']>;
export type ChannelExtrapolationMode = 'hold' | 'linear';
export type AnimationInterpolation = 'linear' | 'hold' | 'bezier';

/** Fixed property paths (upstream `ANIMATION_PROPERTY_PATHS`, Kine names). `params.<key>` and `effects.<id>.params.intensity` are the open families. */
export const ANIMATION_NUMERIC_PATHS = [
  'transform.x',
  'transform.y',
  'transform.scaleX',
  'transform.scaleY',
  'transform.rotate',
  'opacity',
  'style.background.paddingX',
  'style.background.paddingY',
  'style.background.offsetX',
  'style.background.offsetY',
  'style.background.cornerRadius',
] as const;
export const ANIMATION_COLOR_PATHS = ['style.color', 'style.background.color'] as const;
export const ANIMATION_PROPERTY_PATHS = [...ANIMATION_NUMERIC_PATHS, ...ANIMATION_COLOR_PATHS] as const;
export type AnimationPropertyPath = (typeof ANIMATION_PROPERTY_PATHS)[number];
export type AnimationPath = string;

export const isScalarChannel = (c: AnimationChannel): c is ScalarChannel => !c.keys.some((k) => typeof k.value === 'string');

const COLOR = new Set<string>(ANIMATION_COLOR_PATHS);
export const isColorPath = (p: string): boolean => COLOR.has(p);
