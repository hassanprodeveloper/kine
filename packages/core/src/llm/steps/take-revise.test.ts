// take.revise step (S20-T05, DL-99 (4)): discovered, film scope; the issues' fix instructions and the capability card are
// context; the output needs a prompt or a spec.
import { describe, expect, it } from 'vitest';
import { TakeReviseOutputSchema } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './take-revise';

describe('take.revise step', () => {
  it('is discovered with film scope; context carries the fix instructions, the source and the capability card', () => {
    expect(discoverSteps().get('take.revise')).toBe(step);
    expect(step.scope).toBe('film');
    const ctx = step.buildContext(
      {
        nodeId: 'n', cardKind: 'shot_video', sourcePrompt: 'A fox runs', sourceSpec: { duration: 5 },
        issues: [{ category: 'anatomy_artifact', description: 'six legs', fixInstruction: 'show four legs' }],
        capability: { id: 'seedance-2.5' },
      },
      { projectRoot: '/x' },
    ) as { user: string };
    expect(ctx.user).toContain('Source prompt: A fox runs');
    expect(ctx.user).toContain('show four legs');
    expect(ctx.user).toContain('"seedance-2.5"');
  });
  it('output needs a prompt or a spec and is closed', () => {
    expect(TakeReviseOutputSchema.safeParse({ prompt: 'p', changeNote: 'c' }).success).toBe(true);
    expect(TakeReviseOutputSchema.safeParse({ changeNote: 'c' }).success).toBe(false);
    expect(TakeReviseOutputSchema.safeParse({ prompt: 'p', changeNote: 'c', extra: 1 }).success).toBe(false);
  });
});
