import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MalformedEvent, NdjsonSplitter, findResult, initInfo, parseUsageLimits, phaseOf, resultText, usageOf } from './stream';

const fx = (n: string): string => readFileSync(fileURLToPath(new URL(`../../../../test/fixtures/claude-cli/${n}`, import.meta.url)), 'utf8');

describe('NdjsonSplitter (08 §5)', () => {
  it('buffers partial lines across chunks and returns new events per push', () => {
    const s = new NdjsonSplitter();
    expect(s.push('{"type":"a"}\n{"type":')).toEqual([{ type: 'a' }]);
    expect(s.push('"b"}\n')).toEqual([{ type: 'b' }]);
    expect(s.events).toHaveLength(2);
  });
  it('routes non-JSON lines and non-object JSON to stderr, flushes the tail on end()', () => {
    const s = new NdjsonSplitter();
    s.push('warning: x\n[1]\n"str"\n\r\n{"type":"c"}');
    expect(s.events).toEqual([]);
    expect(s.end()).toEqual([{ type: 'c' }]);
    expect(s.stderr).toEqual(['warning: x', '[1]', '"str"']);
  });
});

describe('recorded stream (S2.3, schema-stream.ndjson)', () => {
  const s = new NdjsonSplitter();
  s.push(fx('schema-stream.ndjson'));
  s.end();
  it('finds the result by type although an event follows it', () => {
    expect(s.events.at(-1)?.type).toBe('system');
    const r = findResult(s.events);
    expect(r?.type).toBe('result');
    expect(r?.structured_output).toEqual({ firstLine: 'kine-spike-notes-first-line-7f3a' });
  });
  it('reads init model and version', () => {
    expect(initInfo(s.events)).toMatchObject({ model: 'claude-opus-5-5', version: '2.1.330', apiKeySource: 'none' });
  });
  it('maps events to content-free phases', () => {
    const phases = s.events.map(phaseOf);
    expect(phases).toContain('starting');
    expect(phases).toContain('reading');
    expect(phases).toContain('answering');
    expect(phases.every((p) => p === undefined || ['starting', 'thinking', 'reading', 'answering'].includes(p))).toBe(true);
  });
});

describe('read-schema-events.json (S2.3)', () => {
  it('has a structured_output result', () => {
    const j = JSON.parse(fx('read-schema-events.json')) as { events: Record<string, unknown>[] };
    expect(findResult(j.events)?.structured_output).toEqual({ firstLine: 'kine-spike-notes-first-line-7f3a' });
  });
});

describe('boundary validation (zod)', () => {
  it('a result event with wrong field types throws MalformedEvent', () => {
    expect(() => findResult([{ type: 'result', is_error: 'yes' }])).toThrow(MalformedEvent);
    expect(() => findResult([{ type: 'result', errors: [1] }])).toThrow(MalformedEvent);
    expect(() => findResult([{ type: 'result', total_cost_usd: '0.1' }])).toThrow(MalformedEvent);
  });
  it('an init event with wrong field types throws MalformedEvent', () => {
    expect(() => initInfo([{ type: 'system', subtype: 'init', model: 5 }])).toThrow(MalformedEvent);
  });
  it('unknown event types pass through the splitter unvalidated', () => {
    const s = new NdjsonSplitter();
    expect(s.push('{"type":"brand_new","x":{"y":1}}\n')).toEqual([{ type: 'brand_new', x: { y: 1 } }]);
    expect(phaseOf({ type: 'brand_new' })).toBeUndefined();
    expect(phaseOf({ type: 'assistant', message: { content: 'not an array' } })).toBe('thinking');
  });
});

describe('resultText (P10-g 3)', () => {
  it('takes result on the success arm, errors[] joined on error_* subtypes', () => {
    expect(resultText({ type: 'result', result: 'Not logged in' })).toBe('Not logged in');
    expect(resultText({ type: 'result', subtype: 'error_during_execution', errors: ['a', 'b'] })).toBe('a\nb');
    expect(resultText(undefined)).toBe('');
  });
});

describe('parseUsageLimits (DL-81)', () => {
  const recorded = (): Record<string, unknown> => JSON.parse(readFileSync(fileURLToPath(new URL('./__fixtures__/rate-limit-event.2.1.333.ndjson', import.meta.url)), 'utf8').trim()) as Record<string, unknown>;
  const info = (i: Record<string, unknown>): Record<string, unknown> => ({ type: 'rate_limit_event', rate_limit_info: i });

  it('reads the recorded 2.1.333 line: session 1 %, weekly 23 %, reset times in ms', () => {
    expect(parseUsageLimits(recorded(), 'claude-cli', 99)).toEqual({
      backend: 'claude-cli',
      observedAt: 99,
      windows: [
        { id: 'session', usedPercent: 1, resetsAt: 1796214000000, status: 'allowed' },
        { id: 'weekly', usedPercent: 23, resetsAt: 1796644800000, status: 'allowed' },
      ],
    });
  });
  it('maps allowed_warning and rejected', () => {
    const r = parseUsageLimits(info({ unifiedWindows: { five_hour: { utilization: 0.9, status: 'allowed_warning' }, seven_day: { utilization: 1, resetsAt: 5, status: 'rejected' } } }), 'b', 1);
    expect(r?.windows).toEqual([
      { id: 'session', usedPercent: 90, resetsAt: null, status: 'warning' },
      { id: 'weekly', usedPercent: 100, resetsAt: 5000, status: 'rejected' },
    ]);
  });
  it('falls back to the top-level utilization/resetsAt with rateLimitType', () => {
    const r = parseUsageLimits(info({ status: 'allowed_warning', utilization: 0.8, resetsAt: 10, rateLimitType: 'seven_day' }), 'b', 1);
    expect(r?.windows).toEqual([{ id: 'weekly', usedPercent: 80, resetsAt: 10000, status: 'warning' }]);
  });
  it('ignores unknown shapes', () => {
    for (const ev of [
      { type: 'result' },
      { type: 'rate_limit_event' },
      info({}),
      info({ status: 'allowed' }),
      info({ utilization: 0.5 }),
      info({ utilization: 0.5, rateLimitType: 'seven_day_opus' }),
      info({ unifiedWindows: { five_hour: { utilization: 'x' }, other: { utilization: 0.1 } } }),
      info({ unifiedWindows: 'nope' }),
    ]) expect(parseUsageLimits(ev, 'b', 1)).toBeNull();
  });
});

describe('usageOf (FB2-T02, RF/ A2 A3)', () => {
  const s = new NdjsonSplitter();
  s.push(fx('schema-stream.ndjson'));
  s.end();
  const r = findResult(s.events);
  it('maps the recorded usage line and the 1h cache lifetime', () => {
    expect(usageOf(r!)).toEqual({ tokens: { input: 4, output: 188, cacheRead: 5647, cacheWrite: 5789 }, cacheLifetimeMs: 3_600_000 });
  });
  it('edited copies: 5m-only gives 300000; a missing field gives no tokens', () => {
    const u = r!.usage as Record<string, unknown>;
    const five = { ...r!, usage: { ...u, cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 9 } } };
    expect(usageOf(five).cacheLifetimeMs).toBe(300_000);
    const rest = { ...u };
    delete rest.cache_read_input_tokens;
    const missing = usageOf({ ...r!, usage: rest });
    expect(missing.tokens).toBeUndefined();
    expect(usageOf({ ...r!, usage: { ...u, cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 } } }).cacheLifetimeMs).toBeUndefined();
    expect(usageOf({ type: 'result' })).toEqual({});
  });
});
