// Coverage and variety lint (V6-T06, DL-112): advisory, read-only, profile-driven. `custom` has no checks, so it runs none.
import type { DirectorProfile, ScenePlan } from '@kine/schema';

export interface CoverageWarning {
  code: 'few_moves' | 'no_hero';
  sequenceId: string | null;
  message: string;
}
export interface CoverageSequence {
  sequenceId: string | null;
  /** Indices into the `plans` array. */
  plans: number[];
}
export interface CoverageReport {
  distinctMoves: number;
  minDistinctMoves: number | null;
  warnings: CoverageWarning[];
}

export function coverageLint(plans: readonly ScenePlan[], profile: DirectorProfile, sequences: readonly CoverageSequence[]): CoverageReport {
  const moves = new Set<string>();
  let items = 0;
  for (const p of plans) {
    for (const c of p.coverage) {
      items += 1;
      if (c.camera.kind === 'move') moves.add(c.camera.move);
    }
  }
  const min = profile.pacing.minDistinctMoves ?? null;
  const warnings: CoverageWarning[] = [];
  if (profile.checks.includes('camera_variety') && min !== null && items > 0 && moves.size < min) {
    warnings.push({ code: 'few_moves', sequenceId: null, message: `The film uses ${moves.size} camera moves; this video type suggests at least ${min}.` });
  }
  if (profile.checks.includes('hero_per_sequence')) {
    for (const s of sequences) {
      const own = s.plans.map((i) => plans[i]).filter((p): p is ScenePlan => p !== undefined);
      if (own.length > 0 && own.every((p) => p.signatureShot === null)) {
        warnings.push({ code: 'no_hero', sequenceId: s.sequenceId, message: 'No signature shot is planned yet.' });
      }
    }
  }
  return { distinctMoves: moves.size, minDistinctMoves: min, warnings };
}
