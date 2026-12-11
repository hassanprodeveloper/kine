// Cubic bezier helpers for scalar segments. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/animation/bezier.ts; types are the schema's.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { ScalarKey } from './types';

const BEZIER_SOLVE_ITERATIONS = 20;

export function getBezierPoint({ progress, p0, p1, p2, p3 }: { progress: number; p0: number; p1: number; p2: number; p3: number }): number {
  const mt = 1 - progress;
  return mt * mt * mt * p0 + 3 * mt * mt * progress * p1 + 3 * mt * progress * progress * p2 + progress * progress * progress * p3;
}

export function getDefaultRightHandle({ leftKey, rightKey }: { leftKey: ScalarKey; rightKey: ScalarKey }) {
  return { dt: (rightKey.time - leftKey.time) / 3, dv: (rightKey.value - leftKey.value) / 3 };
}

export function getDefaultLeftHandle({ leftKey, rightKey }: { leftKey: ScalarKey; rightKey: ScalarKey }) {
  return { dt: -(rightKey.time - leftKey.time) / 3, dv: -(rightKey.value - leftKey.value) / 3 };
}

export function solveBezierProgressForTime({ time, leftKey, rightKey }: { time: number; leftKey: ScalarKey; rightKey: ScalarKey }): number {
  let lower = 0;
  let upper = 1;
  const rightHandle = leftKey.rightHandle ?? getDefaultRightHandle({ leftKey, rightKey });
  const leftHandle = rightKey.leftHandle ?? getDefaultLeftHandle({ leftKey, rightKey });
  for (let i = 0; i < BEZIER_SOLVE_ITERATIONS; i++) {
    const mid = (lower + upper) / 2;
    const estimate = getBezierPoint({ progress: mid, p0: leftKey.time, p1: leftKey.time + rightHandle.dt, p2: rightKey.time + leftHandle.dt, p3: rightKey.time });
    if (estimate < time) lower = mid;
    else upper = mid;
  }
  return (lower + upper) / 2;
}
