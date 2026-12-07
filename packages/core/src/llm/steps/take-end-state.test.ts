// take.endState step (V8-T11): discovered, film scope, vision; context names the last frame, the shot action, the last cut and the subjects only.
import { describe, expect, it } from 'vitest';
import { TakeEndStateOutputSchema } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './take-end-state';

describe('take.endState step', () => {
  it('is discovered with film scope, vision, low effort and 4 turns', () => {
    expect(discoverSteps().get('take.endState')).toBe(step);
    expect(step).toMatchObject({ scope: 'film', requires: { vision: true }, maxTurns: 4, effort: 'low' });
  });
  it('context holds the last-frame path, shot action, last cut action and subject names', () => {
    const ctx = step.buildContext(
      { nodeId: 'n', lastFrameRelPath: 'scenes/S/SH01/keyframes/last_T01.png', subjectAction: 'Ana climbs', lastCutAction: 'close on her hands', subjectNames: ['Ana', 'Ben'] },
      { projectRoot: '/x' },
    ) as { user: string; attachments: { relPath: string }[] };
    expect(ctx.user).toContain('scenes/S/SH01/keyframes/last_T01.png');
    expect(ctx.user).toContain('Ana climbs');
    expect(ctx.user).toContain('close on her hands');
    expect(ctx.user).toContain('Ana, Ben');
    expect(ctx.attachments.map((a) => a.relPath)).toEqual(['scenes/S/SH01/keyframes/last_T01.png']);
  });
  it('output schema is closed and validates', () => {
    const ok = { endState: { pose: 'crouched', position: 'left of frame', light: 'cold rim light', props: ['rope'] } };
    expect(TakeEndStateOutputSchema.safeParse(ok).success).toBe(true);
    expect(TakeEndStateOutputSchema.safeParse({ endState: { ...ok.endState, extra: 1 } }).success).toBe(false);
    expect(TakeEndStateOutputSchema.safeParse({ endState: { pose: '' , position: 'a', light: 'b', props: [] } }).success).toBe(false);
  });
});
