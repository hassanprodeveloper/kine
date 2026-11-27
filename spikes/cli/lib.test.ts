import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { childEnv, inheritedClaudeVarNames, missingFlags, parseHelpFlags, parseVersion, redact, REQUIRED_FLAGS, redactAuthStatus, findMarkers, pingSummary } from './lib.ts';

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

test('redactAuthStatus: identity fields masked, structure and authMethod kept', () => {
  const r = redactAuthStatus({ loggedIn: true, authMethod: 'claude.ai', email: 'a@b.com', orgId: 'o-1', orgName: 'Acme', accountUuid: 'u-1', configDirectory: '/Users/x/.cfg', loginExpiresAt: '2026-12-01T00:00:00Z', nested: { organization: 'Acme' } }, { home: '/Users/x' });
  assert.equal(r.authMethod, 'claude.ai');
  assert.equal(r.loggedIn, true);
  assert.equal(r.email, '<REDACTED>');
  assert.equal(r.orgId, '<REDACTED>');
  assert.equal(r.orgName, '<REDACTED>');
  assert.equal(r.accountUuid, '<REDACTED>');
  assert.equal(r.configDirectory, '<HOME>/.cfg');
  assert.equal(r.loginExpiresAt, '<REDACTED>');
  assert.equal((r.nested as Record<string, unknown>).organization, '<REDACTED>');
});

test('findMarkers: the three 08 §6 signed-out markers', () => {
  assert.deepEqual(findMarkers('x Not logged in · Please run /login'), ['Not logged in']);
  assert.deepEqual(findMarkers('{"error":"authentication_failed"} OAuth session expired'), ['authentication_failed', 'OAuth session expired']);
  assert.deepEqual(findMarkers('all good'), []);
});

test('pingSummary: documented result keys, missing ones listed, no content leaked beyond result', () => {
  const s = pingSummary('{"type":"result","subtype":"success","is_error":false,"result":"OK","total_cost_usd":0.01,"usage":{"input_tokens":1,"output_tokens":2},"session_id":"abc"}');
  assert.equal(s.parsed, true);
  assert.equal(s.type, 'result');
  assert.equal(s.subtype, 'success');
  assert.equal(s.is_error, false);
  assert.deepEqual(s.usageKeys, ['input_tokens', 'output_tokens']);
  assert.ok((s.keys as string[]).includes('session_id'));
  assert.equal(pingSummary('not json').parsed, false);
});

test('redactAuthStatus: plan/expiry masked, null kept; spike-out temp path normalised', () => {
  const r = redactAuthStatus({ subscriptionType: 'max', planTier: 'max_5x', loginExpiresAt: '2026-12-19T00:00:00Z', other: null, configDirectory: '/Users/x/Projects/kine-desktop/.spike-out/cli/signed-out-AbC123', projectsDirectory: '/Users/x/Projects/kine-desktop/.spike-out/cli/signed-out-AbC123/projects' }, { home: '/Users/x' });
  assert.equal(r.subscriptionType, '<REDACTED>');
  assert.equal(r.planTier, '<REDACTED>');
  assert.equal(r.loginExpiresAt, '<REDACTED>');
  assert.equal(r.other, null);
  assert.equal(r.configDirectory, '<SPIKE_OUT>/cli/signed-out-<TMP>');
  assert.equal(r.projectsDirectory, '<SPIKE_OUT>/cli/signed-out-<TMP>/projects');
  assert.equal(redact('/a/b/.spike-out/cli/signed-out-Zz9/x'), '<SPIKE_OUT>/cli/signed-out-<TMP>/x');
});
