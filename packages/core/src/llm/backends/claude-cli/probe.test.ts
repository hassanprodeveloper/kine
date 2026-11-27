import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { REQUIRED_FLAGS, missingFlags, parseHelpFlags } from './probe';

const help = readFileSync(
  fileURLToPath(new URL('../../../../test/fixtures/claude-cli/help-2.1.330.txt', import.meta.url)),
  'utf8',
);

describe('capability probe', () => {
  it('finds no missing flags in the 2.1.330 help fixture', () => {
    expect(missingFlags(help)).toEqual([]);
  });
  it('excludes --max-turns from the required list (P10-e)', () => {
    expect(REQUIRED_FLAGS).not.toContain('--max-turns');
    expect(parseHelpFlags(help).has('--max-turns')).toBe(false);
  });
  it('expands the --x[-file] shorthand and comma aliases', () => {
    const flags = parseHelpFlags('  --append-system-prompt[-file] <x>\n  --disallowedTools, --disallowed-tools <t>\n');
    expect(flags).toContain('--append-system-prompt');
    expect(flags).toContain('--append-system-prompt-file');
    expect(flags).toContain('--disallowedTools');
    expect(flags).toContain('--disallowed-tools');
  });
  it('reports --json-schema when the help lacks it', () => {
    const stripped = help.replaceAll('--json-schema', '--xx');
    expect(missingFlags(stripped)).toEqual(['--json-schema']);
  });
  it('reports -p when the help lacks it', () => {
    expect(missingFlags('--verbose')).toContain('-p');
  });
});
