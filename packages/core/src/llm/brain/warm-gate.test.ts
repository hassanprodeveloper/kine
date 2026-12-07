// FB2-T03 (FB-R4): the gate-closed test. No step takes the session path while warm mode is off.
import { describe, expect, it } from 'vitest';
import { CLAUDE_CLI_CAPABILITIES } from '../backends/claude-cli';
import { FAKE_CAPABILITIES } from '../backends/fake';
import { discoverSteps } from '../steps/registry';
import { BRAIN_TOKEN_CAP, WARM_MODE_ON, contextModeFor } from './warm-gate';

const steps = discoverSteps().list();
const byId = (id: string) => steps.find((s) => s.id === id)!;

describe('warm gate (FB2-T03)', () => {
  it('is closed and has no token cap', () => {
    expect(WARM_MODE_ON).toBe(false);
    expect(BRAIN_TOKEN_CAP).toBeNull();
  });
  it('no step takes the session path in production', () => {
    for (const s of steps) expect(contextModeFor(s, CLAUDE_CLI_CAPABILITIES, { chunk: false, warm: WARM_MODE_ON })).not.toBe('session');
  });
  it('with warm on: film session step, check, chunk, replay backend', () => {
    expect(contextModeFor(byId('scene.plan'), CLAUDE_CLI_CAPABILITIES, { chunk: false, warm: true })).toBe('session');
    expect(contextModeFor(byId('take.review'), CLAUDE_CLI_CAPABILITIES, { chunk: false, warm: true })).toBe('fresh');
    expect(contextModeFor(byId('scene.plan'), CLAUDE_CLI_CAPABILITIES, { chunk: true, warm: true })).toBe('fresh');
    expect(contextModeFor(byId('studio.refinePrompt'), CLAUDE_CLI_CAPABILITIES, { chunk: false, warm: true })).toBe('fresh');
    expect(contextModeFor(byId('scene.plan'), FAKE_CAPABILITIES, { chunk: false, warm: true })).toBe('replay');
  });
});
