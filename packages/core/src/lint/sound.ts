// Sound lint (V12-T02): advisory, read-only, profile-driven; only `transition_invalid` is universal.
import type { DirectorProfile, SoundPlan } from '@kine/schema';

export interface SoundFinding {
  code: 'action_without_sound' | 'few_silences' | 'no_turn' | 'transition_invalid';
  sceneId: string | null;
  shotId: string | null;
  cutOrd: number | null;
  message: string;
}
export interface SoundLintScene {
  sceneId: string;
  slugline: string | null;
  shots: { shotId: string; cutOrds: number[] }[];
  plan: SoundPlan | null;
}

export function soundLint(scenes: readonly SoundLintScene[], profile: DirectorProfile): SoundFinding[] {
  const out: SoundFinding[] = [];
  const name = (s: SoundLintScene) => s.slugline ?? 'Untitled scene';

  if (profile.checks.includes('sound_coverage')) {
    for (const s of scenes) {
      if (s.plan === null) continue;
      const have = new Set(s.plan.entries.map((e) => `${e.shotId}#${e.cutOrd}`));
      s.shots.forEach((shot, si) => {
        for (const ord of shot.cutOrds) {
          if (have.has(`${shot.shotId}#${ord}`)) continue;
          out.push({ code: 'action_without_sound', sceneId: s.sceneId, shotId: shot.shotId, cutOrd: ord, message: `${name(s)}, shot ${si + 1}, cut ${ord} has no sound planned.` });
        }
      });
    }
  }

  const need = profile.pacing.silencesBeforeTurn;
  if (profile.checks.includes('planned_silences') && typeof need === 'number') {
    let count = 0;
    let turn: SoundLintScene | null = null;
    for (const s of scenes) {
      if (s.plan === null) continue;
      count += s.plan.silences.length;
      if (s.plan.isTurn) {
        turn = s;
        break;
      }
    }
    if (turn === null) {
      out.push({ code: 'no_turn', sceneId: null, shotId: null, cutOrd: null, message: 'No scene is marked as the turn.' });
    } else if (count < need) {
      out.push({ code: 'few_silences', sceneId: turn.sceneId, shotId: null, cutOrd: null, message: `${count} planned ${count === 1 ? 'silence' : 'silences'} before the turn; this video type suggests at least ${need}.` });
    }
  }

  const index = new Map<string, number>();
  for (const s of scenes) for (const shot of s.shots) index.set(shot.shotId, index.size);
  for (const s of scenes) {
    for (const t of s.plan?.transitions ?? []) {
      const a = index.get(t.fromShotId);
      const b = index.get(t.toShotId);
      const label = t.kind === 'j_cut' ? 'J-cut' : 'L-cut';
      if (a === undefined || b === undefined) {
        out.push({ code: 'transition_invalid', sceneId: s.sceneId, shotId: a === undefined ? t.fromShotId : t.toShotId, cutOrd: null, message: `${name(s)}: the ${label} names a shot that no longer exists.` });
      } else if (b !== a + 1) {
        out.push({ code: 'transition_invalid', sceneId: s.sceneId, shotId: t.fromShotId, cutOrd: null, message: `${name(s)}: the ${label} joins shots that are not next to each other.` });
      }
    }
  }
  return out;
}
