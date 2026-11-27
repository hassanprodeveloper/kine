import test from 'node:test';
import assert from 'node:assert/strict';
import { buildArgs, stdinLine, STDIN_SHAPES, parseEvents, findResult, READ_SCHEMA, assertWriteDenied, assertStrip, PROBE_TOOLS, PROBE_DISALLOWED } from './run.ts';
import { roundCost, redactEvent, pingSummary } from './lib.ts';

const base = { sessionId: '11111111-2222-4333-8444-555555555555', schema: READ_SCHEMA, maxTurns: 3, systemPromptFile: '/tmp/x/system.md' };

test('buildArgs equals the 08 §4 list, exact order and values', () => {
  assert.deepEqual(buildArgs({ ...base, effort: 'low' }), [
    '-p',
    '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
    '--session-id', base.sessionId,
    '--json-schema', JSON.stringify(READ_SCHEMA),
    '--tools', 'Read,Glob,Grep',
    '--disallowedTools', 'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*',
    '--permission-mode', 'dontAsk',
    '--safe-mode', '--strict-mcp-config',
    '--max-turns', '3',
    '--append-system-prompt-file', '/tmp/x/system.md',
    '--effort', 'low',
  ]);
});

test('buildArgs omits --effort when unset; rejects bad effort and non-uuid-v4 session id', () => {
  assert.equal(buildArgs(base).includes('--effort'), false);
  assert.throws(() => buildArgs({ ...base, effort: 'ultra' as never }));
  assert.throws(() => buildArgs({ ...base, sessionId: '01ARZ3NDEKTSV4RRFFQ69G5FAV' }));
});

test('stdin line builder: three probe shapes, one JSON line each', () => {
  const sdk = JSON.parse(stdinLine('sdk', 'hi'));
  assert.deepEqual(sdk, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] }, parent_tool_use_id: null });
  const noParent = JSON.parse(stdinLine('no-parent', 'hi'));
  assert.deepEqual(noParent, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] } });
  const str = JSON.parse(stdinLine('string-content', 'hi'));
  assert.deepEqual(str, { type: 'user', message: { role: 'user', content: 'hi' } });
  assert.deepEqual([...STDIN_SHAPES], ['sdk', 'no-parent', 'string-content']);
  for (const s of STDIN_SHAPES) assert.ok(stdinLine(s, 'a\nb').endsWith('\n') && stdinLine(s, 'a\nb').split('\n').length === 2);
});

test('parseEvents / findResult: result found by type, not position; non-JSON lines skipped', () => {
  const out = '{"type":"system","subtype":"init"}\nnoise\n{"type":"result","subtype":"success"}\n{"type":"system","subtype":"task_notification"}\n';
  const ev = parseEvents(out);
  assert.equal(ev.length, 3);
  assert.equal(findResult(ev)?.subtype, 'success');
  assert.equal(findResult([]), undefined);
});

test('roundCost rounds in code; pingSummary applies it', () => {
  assert.equal(roundCost(0.07412345), 0.07);
  assert.equal(roundCost(undefined), undefined);
  assert.equal(pingSummary('{"type":"result","total_cost_usd":0.07412345}').total_cost_usd, 0.07);
});

test('redactEvent: ids hashed stably, cost rounded, identity masked, paths/urls/emails redacted', () => {
  const r = redactEvent({ type: 'result', session_id: 'abc-123', uuid: 'abc-123', total_cost_usd: 0.123456, email: 'a@b.com', cwd: '/Users/x/p', text: 'see https://e.com a@b.com', modelUsage: { m: { costUSD: 0.0191 } } }, { home: '/Users/x' }) as Record<string, any>;
  assert.match(r.session_id, /^<ID:[0-9a-f]{8}>$/);
  assert.equal(r.session_id, r.uuid);
  assert.equal(r.total_cost_usd, 0.12);
  assert.equal(r.modelUsage.m.costUSD, 0.02);
  assert.equal(r.email, '<REDACTED>');
  assert.equal(r.cwd, '<HOME>/p');
  assert.equal(r.text, 'see <URL> <REDACTED:email>');
});

test('redactEvent: uuids inside strings, encoded home, tmp uid dir, thinking signature', () => {
  const r = redactEvent({ command: 'claude --session-id c8ef8805-840f-456e-b4f0-777188a4611f', scratchpad_path: '/private/tmp/claude-501/-Users-x-Projects-p/s/scratchpad', block: { type: 'thinking', signature: 'A'.repeat(200) } }, { home: '/Users/x' }) as Record<string, any>;
  assert.match(r.command, /^claude --session-id <ID:[0-9a-f]{8}>$/);
  assert.equal(r.scratchpad_path, '<TMP>/claude-<UID>/<HOME-ENC>-Projects-p/s/scratchpad');
  assert.match(r.block.signature, /^<B64:[0-9a-f]{16}>$/);
});

test('buildArgs probe override: only --tools and --disallowedTools differ', () => {
  const std = buildArgs(base);
  const probe = buildArgs({ ...base, tools: PROBE_TOOLS, disallowedTools: PROBE_DISALLOWED });
  assert.equal(PROBE_TOOLS, 'Read,Glob,Grep,Write');
  assert.equal(PROBE_DISALLOWED, 'Bash,Edit,NotebookEdit,WebFetch,WebSearch,Task,mcp__*');
  const diff = std.map((a, i) => [a, probe[i]]).filter(([a, b]) => a !== b);
  assert.deepEqual(diff, [['Read,Glob,Grep', 'Read,Glob,Grep,Write'], ['Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*', PROBE_DISALLOWED]]);
});

test('assertWriteDenied: plain §4 run needs no write tool in init and no out.txt', () => {
  const ok = { probe: false, initTools: ['Glob', 'Grep', 'Read', 'StructuredOutput'], fileCreated: false, permissionDenials: 0, deniedToolResult: false };
  assert.equal(assertWriteDenied(ok).ok, true);
  assert.equal(assertWriteDenied({ ...ok, initTools: [...ok.initTools, 'Write'] }).ok, false);
  assert.equal(assertWriteDenied({ ...ok, fileCreated: true }).ok, false);
});

test('assertWriteDenied: probe needs Write available, a denial, and no out.txt', () => {
  const ok = { probe: true, initTools: ['Glob', 'Grep', 'Read', 'Write', 'StructuredOutput'], fileCreated: false, permissionDenials: 1, deniedToolResult: true };
  assert.equal(assertWriteDenied(ok).ok, true);
  assert.equal(assertWriteDenied({ ...ok, permissionDenials: 0 }).ok, true); // denied tool_result alone is enough
  assert.equal(assertWriteDenied({ ...ok, permissionDenials: 0, deniedToolResult: false }).ok, false);
  assert.equal(assertWriteDenied({ ...ok, fileCreated: true }).ok, false);
  assert.equal(assertWriteDenied({ ...ok, initTools: ['Read'] }).ok, false);
});

test('assertStrip: strip-on succeeds without the key; strip-off fails with it', () => {
  const on = { exitCode: 0, isError: false, apiKeySource: 'none' };
  const off = { exitCode: 1, isError: true, apiKeySource: 'ANTHROPIC_API_KEY' };
  assert.equal(assertStrip(on, off).ok, true);
  assert.equal(assertStrip({ ...on, apiKeySource: 'ANTHROPIC_API_KEY' }, off).ok, false);
  assert.equal(assertStrip({ ...on, isError: true }, off).ok, false);
  assert.equal(assertStrip(on, { ...off, exitCode: 0, isError: false }).ok, false);
});

test('redactEvent: messaging socket pid masked', () => {
  const r = redactEvent({ messaging_socket_path: '/tmp/cc-socks/66386.sock' }) as Record<string, string>;
  assert.equal(r.messaging_socket_path, '<TMP>/cc-socks/<PID>.sock');
});

test('buildArgs: systemPromptFile omitted -> no --append-system-prompt-file (probe round 2)', () => {
  const { systemPromptFile: _s, ...noSys } = base;
  assert.equal(buildArgs({ ...noSys, tools: PROBE_TOOLS, disallowedTools: PROBE_DISALLOWED }).includes('--append-system-prompt-file'), false);
  assert.ok(buildArgs(base).includes('--append-system-prompt-file'));
});
