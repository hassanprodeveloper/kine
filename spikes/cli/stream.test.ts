import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NdjsonSplitter, inventory, retryMessage, resumeArgs, firstRunArgs, configDirCheck, STRICT_SCHEMA } from './stream.ts';

const FIX = new URL('./fixtures/stream/schema-stream.ndjson', import.meta.url);

test('splitter: partial lines are buffered across chunks, non-JSON goes to the stderr bucket', () => {
  const s = new NdjsonSplitter();
  s.push('{"type":"sys');
  assert.deepEqual(s.events, []);
  s.push('tem","subtype":"init"}\nnot json at all\n{"type":"res');
  assert.equal(s.events.length, 1);
  assert.deepEqual(s.stderr, ['not json at all']);
  s.push('ult"}\n\n');
  s.end();
  assert.deepEqual(s.events.map((e) => e.type), ['system', 'result']);
});

test('splitter: unterminated last line is flushed by end()', () => {
  const s = new NdjsonSplitter();
  s.push('{"type":"result","subtype":"success"}');
  s.end();
  assert.equal(s.events.length, 1);
});

test('inventory over the recorded S2.3 stream (schema-stream fixture)', () => {
  const s = new NdjsonSplitter();
  s.push(readFileSync(FIX, 'utf8'));
  s.end();
  assert.deepEqual(s.stderr, []);
  const inv = inventory(s.events);
  assert.deepEqual(inv.types, [
    'system/session_state_changed', 'system/init', 'assistant', 'rate_limit_event', 'user', 'assistant', 'user', 'result/success', 'system/session_state_changed',
  ]);
  assert.equal(inv.resultIndex, 7); // a result is followed by another event: found by type, not by position
  assert.equal(inv.resultFollowedByEvents, true);
  assert.deepEqual(inv.initTools, ['Glob', 'Grep', 'Read', 'StructuredOutput']);
  assert.equal(inv.hasStructuredOutput, true);
  assert.equal(inv.subtype, 'success');
  assert.equal(inv.isError, false);
  assert.equal(typeof inv.numTurns, 'number');
  assert.equal(inv.hasDurationMs, true);
  assert.equal(inv.structuredOutputToolEvents > 0, true);
  assert.ok(inv.sessionId);
});

test('inventory: error-arm result carries errors[] and no structured_output', () => {
  const inv = inventory([{ type: 'result', subtype: 'error_max_structured_output_retries', is_error: true, errors: ['x'] }]);
  assert.equal(inv.hasStructuredOutput, false);
  assert.deepEqual(inv.errors, ['x']);
  assert.equal(inv.isError, true);
});

test('resume run argv: --resume <same id> replaces --session-id, stricter schema', () => {
  const id = '11111111-2222-4333-8444-555555555555';
  const first = firstRunArgs(id, '<dir>/system.md');
  assert.equal(first[first.indexOf('--session-id') + 1], id);
  const re = resumeArgs(id, '<dir>/system.md');
  assert.equal(re[re.indexOf('--resume') + 1], id);
  assert.ok(!re.includes('--session-id'));
  assert.equal(re[re.indexOf('--json-schema') + 1], JSON.stringify(STRICT_SCHEMA));
  assert.ok(re.includes('--input-format') && re.includes('stream-json'));
});

test('retry message uses the 08 §5 wording', () => {
  assert.equal(retryMessage('firstLine: required'), 'Your previous output failed validation: firstLine: required; return the corrected object');
});

test('config-dir check compares auth status configDirectory with the passed dir', () => {
  assert.equal(configDirCheck('/tmp/x', JSON.stringify({ configDirectory: '/tmp/x' })).ok, true);
  assert.equal(configDirCheck('/tmp/x', JSON.stringify({ configDirectory: '/home/u/.claude' })).ok, false);
  assert.equal(configDirCheck('/tmp/x', 'garbage').ok, false);
});
