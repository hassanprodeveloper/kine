import { describe, expect, it } from 'vitest';
import { ShotFixIssuesOutputSchema, step, type ShotFixIssuesInput } from './shot-fix-issues';
import { discoverSteps } from './registry';

const input: ShotFixIssuesInput = {
  shotId: 'sh1', nodeId: 'n1', specJson: '{}', promptOverride: 'Ana on the roof.',
  issues: [{ source: 'lint', code: 'vague', message: '"cool" is vague.', field: 'mood' }],
  fixableFields: ['mood'], capability: { promptMaxChars: 20 }, subjects: [{ id: 'sb1', name: 'Ana' }],
};
const check = (o: unknown, i = input) => step.postValidate!(ShotFixIssuesOutputSchema.parse({ unresolved: [], ...(o as object) }), i);

describe('shot.fixIssues step', () => {
  it('is registered with the 08 §7 settings', () => {
    const s = discoverSteps().get('shot.fixIssues');
    expect([s.scope, s.maxTurns, s.effort, s.requires]).toEqual(['film', 3, 'medium', {}]);
  });
  it('accepts a patch of a named field', () => expect(check({ spec: { mood: 'tense' } })).toEqual([]));
  it.each(['durationSec', 'references'])('rejects %s', (k) => {
    const v = k === 'durationSec' ? 9 : [];
    expect(check({ spec: { [k]: v } })).toEqual([`${k} must not be changed`]);
  });
  it('rejects a field no issue names', () => expect(check({ spec: { lighting: 'dim' } })).toEqual(['lighting is not named by any issue']));
  it('rejects an unknown dialogue speaker', () => {
    const i = { ...input, fixableFields: ['dialogue'] };
    expect(check({ spec: { dialogue: [{ speakerSubjectId: 'zz', line: 'Hi', delivery: null }] } }, i)).toEqual(['dialogue names unknown subject zz']);
  });
  it('rejects an overlong proposal and a proposal without an override', () => {
    expect(check({ spec: {}, overrideProposal: 'x'.repeat(21) })).toEqual(['overrideProposal is over 20 characters']);
    expect(check({ spec: {}, overrideProposal: 'ok' }, { ...input, promptOverride: null })).toEqual(['overrideProposal given but the shot has no custom prompt']);
  });
  it('sends the fixable fields and the issues', async () => {
    const user = ((await step.buildContext(input, {} as never)) as { user: string }).user;
    expect(user).toContain('Fields you may change: mood');
    expect(user).toContain('[lint vague] "cool" is vague. (field: mood)');
  });
});
