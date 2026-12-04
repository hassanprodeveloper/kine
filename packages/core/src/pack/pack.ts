export interface PackUnit {
  id: string;
  durationSec: number;
  cuts: number;
  modelKey: string;
  fixed: boolean;
}

export interface PackLimits {
  maxDurationSec: number | null;
  minDurationSec: number | null;
  allowed: number[] | null;
  maxCuts: number;
}

export type PackFlag = 'fixed' | 'too_long' | 'too_short' | 'duration_not_allowed';

export interface PackGroup {
  unitIds: string[];
  durationSec: number;
  cuts: number;
  modelKey: string;
  flags: PackFlag[];
}

const EPS = 1e-9;

function flagsOf(group: PackUnit[], sum: number, limits: PackLimits): PackFlag[] {
  const flags: PackFlag[] = [];
  if (group.length === 1 && group[0]!.fixed) flags.push('fixed');
  if (limits.maxDurationSec !== null && sum > limits.maxDurationSec + EPS) flags.push('too_long');
  if (limits.minDurationSec !== null && sum < limits.minDurationSec - EPS) flags.push('too_short');
  if (limits.allowed && !limits.allowed.some((a) => Math.abs(a - sum) <= EPS)) {
    flags.push('duration_not_allowed');
  }
  return flags;
}

/**
 * Group consecutive units into the fewest generations within the duration and cut caps.
 * A fixed unit and a model change are boundaries. Greedy is optimal because feasibility
 * of a run only shrinks as the run grows.
 */
export function packShots(units: readonly PackUnit[], limits: PackLimits): PackGroup[] {
  const groups: PackGroup[] = [];
  let cur: PackUnit[] = [];
  let sum = 0;
  let cuts = 0;
  const flush = (): void => {
    if (cur.length === 0) return;
    groups.push({
      unitIds: cur.map((u) => u.id),
      durationSec: sum,
      cuts,
      modelKey: cur[0]!.modelKey,
      flags: flagsOf(cur, sum, limits),
    });
    cur = [];
    sum = 0;
    cuts = 0;
  };
  for (const u of units) {
    const last = cur[cur.length - 1];
    const fits =
      last !== undefined &&
      !u.fixed &&
      !last.fixed &&
      u.modelKey === last.modelKey &&
      cuts + u.cuts <= limits.maxCuts &&
      (limits.maxDurationSec === null || sum + u.durationSec <= limits.maxDurationSec + EPS);
    if (!fits) flush();
    cur.push(u);
    sum += u.durationSec;
    cuts += u.cuts;
  }
  flush();
  return groups;
}
