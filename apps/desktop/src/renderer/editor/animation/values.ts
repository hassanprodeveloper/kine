// Typed readers over the resolver. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/values.ts (`volume` dropped, A-E7-10).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { resolveAnimationPathValueAtTime } from './resolve';
import type { ElementAnimations } from './types';

export const resolveOpacityAtTime = (baseOpacity: number, animations: ElementAnimations | undefined, localTime: number): number => resolveAnimationPathValueAtTime(animations, 'opacity', localTime, baseOpacity);
export const resolveNumberAtTime = (baseValue: number, animations: ElementAnimations | undefined, path: string, localTime: number): number => resolveAnimationPathValueAtTime(animations, path, localTime, baseValue);
export const resolveColorAtTime = (baseColor: string, animations: ElementAnimations | undefined, path: 'style.color' | 'style.background.color', localTime: number): string => resolveAnimationPathValueAtTime(animations, path, localTime, baseColor);
