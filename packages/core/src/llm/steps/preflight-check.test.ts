// preflight.check step (V14-T10): discovered, film scope; context carries spec, prompt and subjects; output schema is closed.
import { describe, expect, it } from 'vitest';
import { PreflightCheckOutputSchema } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './preflight-check';

describe('preflight.check step', () => {
  it('is discovered with film scope and puts spec, prompt and subjects in the context', () => {
    expect(discoverSteps().get('preflight.check')).toBe(step);
    expect(step.scope).toBe('film');
    const ctx = step.buildContext({ nodeId: 'n', shotId: 's', specJson: '{"mood":"calm"}', prompt: 'A fox runs', subjects: ['Ana'] }, { projectRoot: '/x' }) as { user: string };
    expect(ctx.user).toContain('{"mood":"calm"}');
    expect(ctx.user).toContain('A fox runs');
    expect(ctx.user).toContain('Ana');
  });
  it('the output schema is closed', () => {
    const ok = { ok: true, issues: [] };
    expect(PreflightCheckOutputSchema.safeParse(ok).success).toBe(true);
    expect(PreflightCheckOutputSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(PreflightCheckOutputSchema.safeParse({ ok: false, issues: [{ type: 'other', severity: 'low', note: 'x' }] }).success).toBe(false);
  });
});
