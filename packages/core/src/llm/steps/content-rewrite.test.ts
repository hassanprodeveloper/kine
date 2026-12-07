// content.rewrite step (V14-T10): discovered, film scope; context carries the rejected prompt and the provider message.
import { describe, expect, it } from 'vitest';
import { ContentRewriteOutputSchema } from '@kine/schema';
import { minimalShotSpec } from '../../commands/shot/create';
import { discoverSteps } from './registry';
import { step } from './content-rewrite';

describe('content.rewrite step', () => {
  it('is discovered with film scope and puts the rejected prompt and message in the context', () => {
    expect(discoverSteps().get('content.rewrite')).toBe(step);
    expect(step.scope).toBe('film');
    const ctx = step.buildContext({ nodeId: 'n', specJson: '{}', prompt: 'A fox bleeds', rejection: 'blocked' }, { projectRoot: '/x' }) as { user: string };
    expect(ctx.user).toContain('A fox bleeds');
    expect(ctx.user).toContain('blocked');
  });
  it('the output needs a full spec, a prompt and a change note', () => {
    const out = { spec: minimalShotSpec('A fox', 5), prompt: 'A fox', changeNote: 'x' };
    expect(ContentRewriteOutputSchema.safeParse(out).success).toBe(true);
    expect(ContentRewriteOutputSchema.safeParse({ ...out, spec: {} }).success).toBe(false);
    expect(ContentRewriteOutputSchema.safeParse({ ...out, extra: 1 }).success).toBe(false);
  });
});
