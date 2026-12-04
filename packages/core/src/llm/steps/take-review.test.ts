// take.review step (V9-T02): discovered, film scope, vision; the context holds the spec, every cut, the sent prompt, the rubric and the sheets.
import { describe, expect, it } from 'vitest';
import { RUBRIC_TEXT, TakeReviewOutputSchema } from '@kine/schema';
import { discoverSteps } from './registry';
import { step } from './take-review';
import recorded from './__fixtures__/take-review.json';

const spec = {
  subjectAction: 'Ana climbs the fire escape', shotSize: null, cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null,
  environment: null, dialogue: [], sound: null, references: [], continuityNotes: null, negative: null, durationSec: 5,
};

describe('take.review step', () => {
  it('is discovered with film scope and vision', () => {
    expect(discoverSteps().get('take.review')).toBe(step);
    expect(step).toMatchObject({ scope: 'film', requires: { vision: true }, maxTurns: 8, effort: 'medium' });
  });
  it('context holds spec, every cut, sent prompt, rubric, sheets and frames, and nothing else', () => {
    const cuts = [
      { ord: 1, startSec: 0, endSec: 2, framing: null, angle: null, move: null, action: 'wide on the roof', dialogue: null, refs: [] },
      { ord: 2, startSec: 2, endSec: 5, framing: null, angle: null, move: null, action: 'close on her hands', dialogue: null, refs: [] },
    ];
    const ctx = step.buildContext(
      { nodeId: 'n', shotSpec: spec, cuts, sentPrompt: 'Ana climbs, rain', rubric: RUBRIC_TEXT, attachments: [{ relPath: 'f/01.jpg', mime: 'image/jpeg', purpose: 'frame 1' }], sheets: [{ subject: 'Ana', relPath: 'sheets/ana.png' }] },
      { projectRoot: '/x' },
    ) as { user: string; attachments: { relPath: string }[] };
    expect(ctx.user).toContain('Ana climbs the fire escape');
    expect(ctx.user).toContain('wide on the roof');
    expect(ctx.user).toContain('close on her hands');
    expect(ctx.user).toContain('Prompt that was sent: Ana climbs, rain');
    expect(ctx.user).toContain(RUBRIC_TEXT.identity);
    expect(ctx.user).toContain(RUBRIC_TEXT.technical);
    expect(ctx.user).toContain('- Ana: sheets/ana.png');
    expect(ctx.attachments.map((a) => a.relPath)).toEqual(['f/01.jpg']);
  });
  it('the recorded output matches the closed schema', () => {
    expect(TakeReviewOutputSchema.safeParse(recorded).success).toBe(true);
  });
});
