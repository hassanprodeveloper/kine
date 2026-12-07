import { describe, expect, it } from 'vitest';
import type { LlmRequest } from '@kine/schema';
import { DISALLOWED_TOOLS, buildArgs, userMessageLine } from './args';

const SID = '3f2b8c1e-9d4a-4e0b-8a57-1c6d2e9f0a11';
const req: LlmRequest = {
  stepId: 'script.extract',
  runId: 'r1',
  sessionId: SID,
  system: 'sys',
  user: 'Hello',
  attachments: [],
  outputSchema: { title: 'script.extract', type: 'object' },
  workingDir: '/proj',
  timeoutMs: 1000,
  maxTurns: 3,
};
const settings = { model: '', effort: '', inheritUserConfig: false };
const SYS = '/tmp/run/system.md';

describe('buildArgs (08 §4)', () => {
  it('new run: exactly the §4 flag set, text-only step has --tools ""', () => {
    expect(buildArgs({ req, settings, systemFile: SYS })).toEqual([
      '-p',
      '--input-format', 'stream-json',
      '--output-format', 'stream-json',
      '--verbose',
      '--session-id', SID,
      '--json-schema', JSON.stringify(req.outputSchema),
      '--tools', '',
      '--disallowedTools', 'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*',
      '--permission-mode', 'dontAsk',
      '--safe-mode',
      '--strict-mcp-config',
      '--max-turns', '3',
      '--append-system-prompt-file', SYS,
    ]);
    expect(DISALLOWED_TOOLS).toBe('Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch,Task,mcp__*');
  });

  it('steps with attachments get Read,Glob,Grep', () => {
    const a = buildArgs({ req: { ...req, attachments: [{ relPath: 'a.png', mime: 'image/png', purpose: 'p' }] }, settings, systemFile: SYS });
    expect(a[a.indexOf('--tools') + 1]).toBe('Read,Glob,Grep');
  });

  it('resume replaces --session-id and keeps every other flag', () => {
    const a = buildArgs({ req, settings, systemFile: SYS, resume: SID });
    expect(a).toContain('--resume');
    expect(a[a.indexOf('--resume') + 1]).toBe(SID);
    expect(a).not.toContain('--session-id');
    expect(a).toContain('--json-schema');
    expect(a).toContain('--permission-mode');
  });

  it('inheritUserConfig drops exactly --safe-mode and --strict-mcp-config', () => {
    const on = buildArgs({ req, settings: { ...settings, inheritUserConfig: true }, systemFile: SYS });
    const off = buildArgs({ req, settings, systemFile: SYS });
    expect(on).not.toContain('--safe-mode');
    expect(on).not.toContain('--strict-mcp-config');
    expect(off.filter((x) => !on.includes(x))).toEqual(['--safe-mode', '--strict-mcp-config']);
    for (const keep of ['--tools', '--disallowedTools', '--permission-mode']) expect(on).toContain(keep);
  });

  it('--model / --effort: setting wins over the step default, absent when neither', () => {
    expect(buildArgs({ req, settings, systemFile: SYS })).not.toContain('--model');
    expect(buildArgs({ req, settings, systemFile: SYS })).not.toContain('--effort');
    const a = buildArgs({ req: { ...req, effort: 'low', model: 'm1' }, settings: { ...settings, effort: 'high', model: 'm2' }, systemFile: SYS });
    expect(a.slice(a.indexOf('--model'), a.indexOf('--model') + 2)).toEqual(['--model', 'm2']);
    expect(a.slice(a.indexOf('--effort'), a.indexOf('--effort') + 2)).toEqual(['--effort', 'high']);
    const f = buildArgs({ req: { ...req, fromFilm: true, model: 'opus', effort: 'medium' }, settings: { ...settings, model: 's', effort: 'max' }, systemFile: SYS });
    expect(f.slice(f.indexOf('--model'), f.indexOf('--model') + 2)).toEqual(['--model', 'opus']);
    expect(f.slice(f.indexOf('--effort'), f.indexOf('--effort') + 2)).toEqual(['--effort', 'medium']);
    const b = buildArgs({ req: { ...req, effort: 'low' }, settings, systemFile: SYS });
    expect(b[b.indexOf('--effort') + 1]).toBe('low');
  });

  it('omits --max-turns when the request has none; never --bare or skip-permissions', () => {
    const a = buildArgs({ req: { ...req, maxTurns: undefined }, settings, systemFile: SYS });
    expect(a).not.toContain('--max-turns');
    expect(a).not.toContain('--bare');
    expect(a).not.toContain('--dangerously-skip-permissions');
  });

  it('carries no secret or user prompt in argv', () => {
    expect(buildArgs({ req, settings, systemFile: SYS }).join(' ')).not.toContain('Hello');
  });
});

describe('buildArgs json schema', () => {
  it('omits the $schema key the claude CLI cannot resolve', () => {
    const withMeta = { ...req, outputSchema: { $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' } };
    const a = buildArgs({ req: withMeta, settings: { model: '', effort: '', inheritUserConfig: false }, systemFile: '/t/system.md' });
    expect(a[a.indexOf('--json-schema') + 1]).toBe('{"type":"object"}');
  });
});

describe('userMessageLine', () => {
  it('is the S2.3 stream-json user message plus a newline', () => {
    expect(userMessageLine('hi')).toBe(`${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'hi' }] }, parent_tool_use_id: null })}\n`);
  });
});
