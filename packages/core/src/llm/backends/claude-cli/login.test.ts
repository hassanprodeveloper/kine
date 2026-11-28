import { describe, expect, it } from 'vitest';
import type { ProcessRunner, SpawnOptions, SpawnResult } from '../../../host/ports';
import { openClaudeLogin, type LoginDeps } from './login';

type Call = { file: string; args: string[]; opts: SpawnOptions };
function recorder(r: Partial<SpawnResult> = {}): ProcessRunner & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    spawn(file, args, opts) {
      calls.push({ file, args, opts });
      return Promise.resolve({ code: 0, signal: null, stdout: '', stderr: '', ...r });
    },
  };
}

function deps(over: Partial<LoginDeps> & { runner: ProcessRunner }) {
  const written: { path: string; content: string; mode: number }[] = [];
  const removed: string[] = [];
  const d: LoginDeps = {
    platform: 'darwin',
    tempDir: '/tmp/kine',
    claudePath: '/Users/me/.local/bin/claude',
    now: () => 42,
    writeFile: (path, content, mode) => void written.push({ path, content, mode }),
    removeFile: (path) => void removed.push(path),
    ...over,
  };
  return { d, written, removed };
}

describe('openClaudeLogin (08 §2 "Signed out")', () => {
  it('macOS: writes an executable temp .command running claude, then `open -a Terminal <file>`', async () => {
    const runner = recorder();
    const { d, written } = deps({ runner });
    await openClaudeLogin(d);
    expect(written).toHaveLength(1);
    const w = written[0]!;
    expect(w.path).toMatch(/^\/tmp\/kine\/claude-login-.*\.command$/);
    expect(w.mode & 0o100).toBeTruthy();
    expect(w.content.startsWith('#!/bin/bash\n')).toBe(true);
    expect(w.content).toContain(`'/Users/me/.local/bin/claude'`);
    expect(runner.calls).toEqual([{ file: 'open', args: ['-a', 'Terminal', w.path], opts: {} }]);
  });

  it('macOS: the file mode is exactly 0o700 and the call returns the script path', async () => {
    const { d, written } = deps({ runner: recorder() });
    const path = await openClaudeLogin(d);
    expect(written[0]!.mode).toBe(0o700);
    expect(path).toBe(written[0]!.path);
  });

  it('macOS: the previous .command file is removed on the next call, never the new one', async () => {
    const { d, written, removed } = deps({ runner: recorder() });
    const first = await openClaudeLogin(d);
    expect(removed).toEqual([]);
    const second = await openClaudeLogin({ ...d, now: () => 43 }, first);
    expect(removed).toEqual([first]);
    expect(second).toBe(written[1]!.path);
    expect(second).not.toBe(first);
  });

  it('macOS: a failed launch still removes the file it just wrote', async () => {
    const { d, written, removed } = deps({ runner: recorder({ code: 1 }) });
    await expect(openClaudeLogin(d)).rejects.toBeDefined();
    expect(removed).toEqual([written[0]!.path]);
  });

  it('Windows returns null (no file)', async () => {
    const { d } = deps({ runner: recorder(), platform: 'win32' });
    expect(await openClaudeLogin(d)).toBeNull();
  });

  it('macOS: single quotes in the path are escaped for the shell', async () => {
    const { d, written } = deps({ runner: recorder(), claudePath: "/Users/o'brien/claude" });
    await openClaudeLogin(d);
    expect(written[0]!.content).toContain(`'/Users/o'\\''brien/claude'`);
  });

  it('macOS: falls back to the bare command when no path is known', async () => {
    const { d, written } = deps({ runner: recorder(), claudePath: null });
    await openClaudeLogin(d);
    expect(written[0]!.content.trim().split('\n').at(-1)).toBe('claude');
  });

  it('Windows: `cmd /c start cmd /k claude`, no shell, no file written (UNVERIFIED on Windows)', async () => {
    const runner = recorder();
    const { d, written } = deps({ runner, platform: 'win32' });
    await openClaudeLogin(d);
    expect(written).toHaveLength(0);
    expect(runner.calls).toEqual([{ file: 'cmd', args: ['/c', 'start', 'cmd', '/k', 'claude'], opts: {} }]);
  });

  it('a failing launcher rejects with llm_failed', async () => {
    const { d } = deps({ runner: recorder({ code: 1, stderr: 'no terminal' }) });
    await expect(openClaudeLogin(d)).rejects.toMatchObject({ kine: { code: 'llm_failed' } });
  });

  it('other platforms are not supported', async () => {
    const { d } = deps({ runner: recorder(), platform: 'linux' });
    await expect(openClaudeLogin(d)).rejects.toMatchObject({ kine: { code: 'llm_capability_missing' } });
  });
});
