// look.derive step (V3-T05, DL-111): discovered, film scope, vision; the context carries the description and the image attachment.
import { describe, expect, it } from 'vitest';
import { LookDeriveOutputSchema } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './look-derive';

const axes = { lens: 'a', light: 'b', palette: 'c', filmLook: 'd', texture: 'e', pace: 'f' };

describe('look.derive step', () => {
  it('is discovered with film scope, effort low and 3 turns', () => {
    expect(discoverSteps().get('look.derive')).toBe(step);
    expect(step.scope).toBe('film');
    expect(step.effort).toBe('low');
    expect(step.maxTurns).toBe(3);
  });
  it('the assembled context holds the film guide heading and the description', () => {
    const guide = discoverSteps().get('look.derive')!;
    const ctx = guide.buildContext({ nodeId: 'n', description: ' rainy dusk ' }, { projectRoot: '/x' }) as { user: string; attachments: unknown[] };
    expect(ctx.user).toContain('Description: rainy dusk');
    expect(ctx.attachments).toEqual([]);
  });
  it('an image rides as an attachment', () => {
    const ctx = step.buildContext({ nodeId: 'n', image: { relPath: 'assets/a.png', mime: 'image/png' } }, { projectRoot: '/x' }) as { attachments: { relPath: string }[] };
    expect(ctx.attachments).toEqual([{ relPath: 'assets/a.png', mime: 'image/png', purpose: expect.any(String) }]);
  });
  it('the output schema takes six axes and refuses a missing or over-long one', () => {
    expect(LookDeriveOutputSchema.safeParse({ axes }).success).toBe(true);
    const five: Record<string, string> = { ...axes }; delete five['pace'];
    expect(LookDeriveOutputSchema.safeParse({ axes: five }).success).toBe(false);
    expect(LookDeriveOutputSchema.safeParse({ axes: { ...axes, lens: 'x'.repeat(121) } }).success).toBe(false);
    expect(LookDeriveOutputSchema.safeParse({ axes: { ...axes, lens: '' } }).success).toBe(false);
  });
});
