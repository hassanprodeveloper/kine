import { expect, it } from 'vitest';
import { CLAUDE_CLI_CAPABILITIES } from './index';
import { CLAUDE_DEFAULT_MODEL, CLAUDE_EFFORT_LEVELS, CLAUDE_MODELS } from './models';

it('every entry has an official source', () => {
  for (const m of CLAUDE_MODELS) expect(m.source).toContain('https://code.claude.com/docs/en/');
});
it('ids are unique and the default is listed', () => {
  const ids = CLAUDE_MODELS.map((m) => m.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).toContain(CLAUDE_DEFAULT_MODEL);
});
it('capabilities derive from the manifest', () => {
  expect(CLAUDE_CLI_CAPABILITIES.models).toEqual(CLAUDE_MODELS.map((m) => m.id));
  expect(CLAUDE_CLI_CAPABILITIES.effortLevels).toEqual(CLAUDE_EFFORT_LEVELS);
  expect(CLAUDE_CLI_CAPABILITIES.modelLabels?.opus).toBe('Opus');
});
