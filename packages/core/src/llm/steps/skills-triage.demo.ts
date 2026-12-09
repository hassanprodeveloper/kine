// Demo output for `skills.triage` (08 line 315): deterministic and rule-based, no model (A-FB4-T03-5).
import type { SkillsTriageInput, SkillsTriageOutput } from './skills-triage';

export const DEMO_TRIAGE_WORDS = ['film', 'video', 'image', 'shot', 'scene', 'script', 'story', 'storyboard', 'camera', 'sound', 'music', 'edit', 'color', 'prompt'];

export function demoOutput(input: SkillsTriageInput): SkillsTriageOutput {
  return {
    results: input.skills.map((s) => {
      const text = `${s.name} ${s.description}`.toLowerCase();
      const hit = DEMO_TRIAGE_WORDS.find((w) => text.includes(w));
      return hit === undefined ? { id: s.id, relevant: false, reason: 'No film studio terms' } : { id: s.id, relevant: true, reason: `Mentions ${hit}` };
    }),
  };
}
