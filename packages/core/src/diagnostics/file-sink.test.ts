import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createDiagnostics } from './diagnostics.module';
import { createFileSink } from './file-sink';

const tmp = () => mkdtempSync(join(tmpdir(), 'kine-sink-'));

describe('createFileSink', () => {
  it('writes redacted lines and never the registered secret', () => {
    const dir = join(tmp(), 'logs');
    const d = createDiagnostics(createFileSink(dir));
    d.registerSecret('sk-abcdef123456');
    d.log('info', { note: 'bad sk-abcdef123456', nested: { v: 'sk-abcdef123456' }, headers: { authorization: 'Bearer zzz' } }, 'sk-abcdef123456');
    const text = readFileSync(join(dir, 'engine.log'), 'utf8');
    expect(text).not.toContain('sk-abcdef123456');
    expect(text).not.toContain('Bearer zzz');
    expect(text).toContain('***3456');
    expect(text.endsWith('\n')).toBe(true);
  });

  it('rotates and keeps at most `files` files', () => {
    const dir = tmp();
    const sink = createFileSink(dir, { maxBytes: 50, files: 3 });
    for (let i = 0; i < 12; i++) sink('info', `line-${i}-${'x'.repeat(30)}`);
    expect(readdirSync(dir).sort()).toEqual(['engine.log', 'engine.log.1', 'engine.log.2']);
    expect(readFileSync(join(dir, 'engine.log'), 'utf8')).toContain('line-11');
  });

  it('does not throw when the directory is unusable and reports once', () => {
    const base = tmp();
    const blocker = join(base, 'file');
    writeFileSync(blocker, 'x');
    let errors = 0;
    const sink = createFileSink(join(blocker, 'logs'), { onError: () => errors++ });
    expect(() => {
      sink('error', 'a');
      sink('error', 'b');
    }).not.toThrow();
    expect(errors).toBe(1);
  });
});
