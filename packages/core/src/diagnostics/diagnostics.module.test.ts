import { describe, expect, it } from 'vitest';
import { createDiagnostics, type LogLevel } from './diagnostics.module';

const rig = () => {
  const lines: Array<[LogLevel, string]> = [];
  return { lines, d: createDiagnostics((l, s) => void lines.push([l, s])) };
};

describe('diagnostics service', () => {
  it('counts per module and code', () => {
    const { d } = rig();
    d.count('tracker', 'poll_failed');
    d.count('tracker', 'poll_failed');
    expect(d.counters()['tracker.poll_failed']).toBe(2);
  });
  it('redacts and scrubs registered secrets', () => {
    const { d, lines } = rig();
    d.registerSecret('sk-abcdef123456');
    d.log('warn', { token: 'x', note: 'bad sk-abcdef123456' }, 'm');
    expect(lines[0]![1]).toBe('{"token":"[redacted]","note":"bad ***3456","msg":"m"}');
  });
  it('drops prompts below debug', () => {
    const { d, lines } = rig();
    d.log('info', { prompt: 'secret story' });
    d.log('debug', { prompt: 'secret story' });
    expect(lines[0]![1]).not.toContain('secret story');
    expect(lines[1]![1]).toContain('secret story');
  });
});
