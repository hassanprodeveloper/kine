import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { childEnv, inheritedClaudeVarNames, missingFlags, parseHelpFlags, parseVersion, redact, REQUIRED_FLAGS } from './lib.ts';

test('version regex', () => {
  assert.equal(parseVersion('2.1.330 (Claude Code)\n'), '2.1.330');
  assert.equal(parseVersion('  10.0.1'), '10.0.1');
  assert.equal(parseVersion('claude 2.1.330'), null);
  assert.equal(parseVersion(''), null);
});

test('help flag parser on a captured-style help text', () => {
  const help = [
    '  --append-system-prompt <prompt>   Add text',
    '                                    --append-system-prompt[-file], --add-dir',
    '  --disallowedTools, --disallowed-tools <tools...>  x',
    '  -r, --resume [value]  Resume',
    '  --input-format <format>   y',
  ].join('\n');
  const f = parseHelpFlags(help);
  for (const x of ['--append-system-prompt', '--append-system-prompt-file', '--disallowedTools', '--disallowed-tools', '--resume', '--input-format']) assert.ok(f.has(x), x);
  assert.deepEqual(missingFlags(help, ['--resume', '--max-turns', '--append-system-prompt-file']), ['--max-turns']);
});

test('captured 2.1.330 help fixture: missing-flag result is stable', { skip: !existsSync(new URL('./fixtures/help-2.1.330.txt', import.meta.url)) }, () => {
  const help = readFileSync(new URL('./fixtures/help-2.1.330.txt', import.meta.url), 'utf8');
  const missing = missingFlags(help);
  assert.ok(REQUIRED_FLAGS.length === 15);
  const expected = JSON.parse(readFileSync(new URL('./fixtures/missing-flags-2.1.330.json', import.meta.url), 'utf8'));
  assert.deepEqual(missing, expected);
});

test('childEnv strips exactly the two auth vars, adds KINE_RUN_ID, keeps the rest', () => {
  const base = { ANTHROPIC_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's', ANTHROPIC_BASE_URL: 'u', PATH: '/bin', HOME: '/h' };
  const e = childEnv('run1', base);
  assert.equal('ANTHROPIC_API_KEY' in e, false);
  assert.equal('ANTHROPIC_AUTH_TOKEN' in e, false);
  assert.equal(e.KINE_RUN_ID, 'run1');
  assert.equal(e.CLAUDECODE, '1');
  assert.equal(e.ANTHROPIC_BASE_URL, 'u');
  assert.equal(e.PATH, '/bin');
  assert.deepEqual(inheritedClaudeVarNames(base), ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'CLAUDECODE', 'CLAUDE_CODE_SESSION_ID']);
});

test('redact: home, e-mail, urls, secrets', () => {
  const r = redact('bin /Users/x/.local/bin/claude mail a.b@ex.com see https://ex.com/p?q=1 tok sk-secret-1', { home: '/Users/x', secrets: ['sk-secret-1'] });
  assert.equal(r, 'bin <HOME>/.local/bin/claude mail <REDACTED:email> see <URL> tok <SECRET>');
});
