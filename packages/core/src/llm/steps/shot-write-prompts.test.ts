import { describe, expect, it } from 'vitest';
import { ShotSpecSchema } from '@kine/schema';
import { minimalShotSpec } from '../../commands/shot/create';
import { ShotWritePromptsOutputSchema, step, type ShotWritePromptsInput } from './shot-write-prompts';

const input: ShotWritePromptsInput = {
  sceneId: 's1', nodeId: 'n1', slugline: 'INT. ROOF', summary: 'Ana waits.',
  subjects: [{ id: 'sb1', name: 'Ana' }],
  shots: [{ shotId: 'sh1', order: 1, durationSec: 4, prompt: 'Ana on the roof.' }],
};
const out = (dialogue: unknown[] = []) => ({ shots: [{ shotId: 'sh1', spec: { ...minimalShotSpec('Ana on the roof.', 4), shotSize: 'MS', dialogue } }] });

describe('shot.writePrompts step', () => {
  it('minimalShotSpec parses with ShotSpecSchema', () => {
    expect(ShotSpecSchema.safeParse(minimalShotSpec('x', 3)).success).toBe(true);
  });
  it('a valid output parses and passes postValidate', () => {
    const o = ShotWritePromptsOutputSchema.parse(out([{ speakerSubjectId: 'sb1', line: 'Hi.', delivery: null }]));
    expect(step.postValidate!(o, input)).toEqual([]);
  });
  it('a dialogue line naming an unknown subject fails postValidate', () => {
    const o = ShotWritePromptsOutputSchema.parse(out([{ speakerSubjectId: 'zz', line: 'Hi.', delivery: null }]));
    expect(step.postValidate!(o, input)).toEqual([expect.stringContaining('unknown subject zz')]);
  });
  it('a missing or extra shot fails postValidate', () => {
    const o = ShotWritePromptsOutputSchema.parse({ shots: [{ shotId: 'other', spec: minimalShotSpec('x', 1) }] });
    expect(step.postValidate!(o, input)).toHaveLength(2);
  });
  it('lists context shots under the do-not-write heading and rejects a spec for one', async () => {
    const withCtx: ShotWritePromptsInput = { ...input, context: [{ shotId: 'sh0', order: 2, durationSec: 3, prompt: 'Close on Ana.' }] };
    const user = ((await step.buildContext(withCtx, {} as never)) as { user: string }).user;
    expect(user).toContain('Other shots (do not write):\n- sh0 (shot 2, 3 s): Close on Ana.');
    const o = ShotWritePromptsOutputSchema.parse({ shots: [...out().shots, { shotId: 'sh0', spec: minimalShotSpec('x', 3) }] });
    expect(step.postValidate!(o, withCtx)).toEqual(['unknown shot sh0']);
  });
});
