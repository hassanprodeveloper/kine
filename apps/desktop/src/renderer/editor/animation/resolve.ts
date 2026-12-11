// Animated values of an element at a time, and setting a property (key at the playhead when it has a channel). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/resolve.ts, rendering/animation-values.ts and the setting rule of components/editor/panels/properties/components/property-param-field.tsx, over the Kine element shape and paths (A-E7-9).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { identityTransform, snapToFrame, type EditorEffect, type EditorFps, type EditorTextStyle, type EditorTransform } from '@kine/schema';
import { resolveEffectParamsAtTime, parseEffectParamPath } from './effect-param-channel';
import { getChannelValueAtTime } from './interpolation';
import { upsertKeyframe } from './keyframes';
import { resolveGraphicParamsAtTime } from './graphic-param-channel';
import { isAnimationPath } from './path';
import type { ElementAnimations } from './types';

/** The animatable part of any visual element. */
export interface AnimatableElement {
  transform?: EditorTransform;
  opacity?: number;
  style?: EditorTextStyle;
  params?: Record<string, number | string | boolean>;
  effects?: EditorEffect[];
  animations?: ElementAnimations;
}

export interface AnimatedValues {
  transform: EditorTransform;
  opacity: number;
  style?: EditorTextStyle;
  params?: Record<string, number | string | boolean>;
  effects?: EditorEffect[];
}

/** A time within the element, ticks from its start, clamped to its length (upstream `getElementLocalTime`). */
export const getElementLocalTime = (timelineTime: number, startTime: number, duration: number): number => Math.min(duration, Math.max(0, timelineTime - startTime));

export function resolveAnimationPathValueAtTime(animations: ElementAnimations | undefined, path: string, localTime: number, fallback: number): number;
export function resolveAnimationPathValueAtTime(animations: ElementAnimations | undefined, path: string, localTime: number, fallback: string): string;
export function resolveAnimationPathValueAtTime(animations: ElementAnimations | undefined, path: string, localTime: number, fallback: number | string): number | string {
  return getChannelValueAtTime(animations?.[path], Math.max(0, localTime), fallback as never);
}

/** The element's values at `localTicks`; base values where no channel. */
export function resolveAnimated(element: AnimatableElement, localTicks: number): AnimatedValues {
  const a = element.animations;
  const t = element.transform ?? identityTransform();
  const out: AnimatedValues = { transform: t, opacity: element.opacity ?? 1 };
  if (element.style !== undefined) out.style = element.style;
  if (element.params !== undefined) out.params = element.params;
  if (element.effects !== undefined) out.effects = element.effects;
  if (a === undefined) return out;
  const n = (path: string, base: number) => resolveAnimationPathValueAtTime(a, path, localTicks, base);
  out.transform = { x: n('transform.x', t.x), y: n('transform.y', t.y), scaleX: n('transform.scaleX', t.scaleX), scaleY: n('transform.scaleY', t.scaleY), rotate: n('transform.rotate', t.rotate) };
  out.opacity = n('opacity', out.opacity);
  const s = element.style;
  if (s !== undefined) {
    const b = s.background;
    out.style = {
      ...s,
      color: resolveAnimationPathValueAtTime(a, 'style.color', localTicks, s.color),
      background: {
        ...b,
        color: resolveAnimationPathValueAtTime(a, 'style.background.color', localTicks, b.color),
        paddingX: n('style.background.paddingX', b.paddingX),
        paddingY: n('style.background.paddingY', b.paddingY),
        offsetX: n('style.background.offsetX', b.offsetX),
        offsetY: n('style.background.offsetY', b.offsetY),
        cornerRadius: n('style.background.cornerRadius', b.cornerRadius),
      },
    };
  }
  if (element.params !== undefined) out.params = resolveGraphicParamsAtTime(element.params, a, localTicks);
  if (element.effects !== undefined) out.effects = resolveEffectParamsAtTime(element.effects, a, localTicks);
  return out;
}

function readBase(element: AnimatableElement, path: string): number | string | undefined {
  const fx = parseEffectParamPath(path);
  if (fx !== null) return element.effects?.find((e) => e.id === fx.effectId)?.params[fx.paramKey as 'intensity'];
  let cur: unknown = element;
  for (const part of path.split('.')) cur = (cur as Record<string, unknown> | undefined)?.[part];
  return typeof cur === 'number' || typeof cur === 'string' ? cur : undefined;
}

function writeBase<T extends AnimatableElement>(element: T, path: string, value: number | string): T {
  const next = structuredClone(element) as AnimatableElement & Record<string, unknown>;
  const fx = parseEffectParamPath(path);
  if (fx !== null) {
    const effect = next.effects?.find((e) => e.id === fx.effectId);
    if (effect !== undefined) (effect.params as Record<string, number>)[fx.paramKey] = value as number;
    return next as unknown as T;
  }
  const parts = path.split('.');
  if (parts[0] === 'transform') next.transform = { ...identityTransform(), ...next.transform };
  let cur = next as Record<string, unknown>;
  for (const part of parts.slice(0, -1)) cur = (cur[part] ??= {}) as Record<string, unknown>;
  cur[parts[parts.length - 1]!] = value;
  return next as unknown as T;
}

/** Set a property. With a channel on `path` a key is written at `localTicks` (snapped to the frame when `fps` is given); without one the base value changes. */
export function setAnimatedProperty<T extends AnimatableElement>(element: T, path: string, value: number | string, localTicks: number, fps?: EditorFps): T {
  if (!isAnimationPath(path) || element.animations?.[path] === undefined) return writeBase(element, path, value);
  const time = fps === undefined ? Math.max(0, localTicks) : snapToFrame(Math.max(0, localTicks), fps);
  return { ...element, animations: upsertKeyframe({ animations: element.animations, path, time, value }) };
}

export { readBase as getBaseValue };
