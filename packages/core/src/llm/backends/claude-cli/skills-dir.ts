// Skills for one claude run (11 §5, spike S6-T23): under `--safe-mode` a per-run `--add-dir` folder does not load,
// so the fallback is in force: each selected skill body, headed `## Skill: <name>`, is appended to the system text.
// No temp skills folder is made, so none can leak; the run's own temp dir (system.md) is removed by `run.ts`.
import type { LlmRequest } from '@kine/schema';

export function systemWithSkills(system: string, skills: LlmRequest['skills']): string {
  if (skills === undefined || skills.length === 0) return system;
  return `${system}\n\n${skills.map((s) => `## Skill: ${s.name}\n\n${s.body.trim()}`).join('\n\n')}\n`;
}
