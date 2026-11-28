// `llm.openLogin` (08 §2 "Signed out"): hand the user to Anthropic's own sign-in flow in a terminal.
// macOS: temp `.command` file + `open -a Terminal <file>`. Windows: `cmd /c start cmd /k claude` (UNVERIFIED on Windows, Q-1-70).
import { join } from 'node:path';
import { kineError } from '../../../errors';
import type { ProcessRunner } from '../../../host/ports';

export interface LoginDeps {
  runner: ProcessRunner;
  platform: NodeJS.Platform;
  tempDir: string;
  /** Detected claude binary; null falls back to `claude` on the terminal's PATH. */
  claudePath: string | null;
  now(): number;
  /** Must create exclusively (`flag: 'wx'`, Q-1-80 review) with this mode. */
  writeFile(path: string, content: string, mode: number): void;
  removeFile(path: string): void;
}

const shQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`;

/** Returns the `.command` path written (macOS) so the caller can pass it back as `previous` next time. */
export async function openClaudeLogin(d: LoginDeps, previous: string | null = null): Promise<string | null> {
  if (previous) d.removeFile(previous);
  let script: string | null = null;
  let file: string;
  let args: string[];
  if (d.platform === 'darwin') {
    script = join(d.tempDir, `claude-login-${d.now()}.command`);
    d.writeFile(script, `#!/bin/bash\n${d.claudePath ? shQuote(d.claudePath) : 'claude'}\n`, 0o700);
    file = 'open';
    args = ['-a', 'Terminal', script];
  } else if (d.platform === 'win32') {
    file = 'cmd';
    args = ['/c', 'start', 'cmd', '/k', 'claude'];
  } else {
    throw kineError('llm_capability_missing', `Signing in from Kine is not supported on ${d.platform}`, { scope: 'llm', at: d.now() });
  }
  const r = await d.runner.spawn(file, args, {});
  if (r.code !== 0) {
    if (script) d.removeFile(script);
    throw kineError('llm_failed', `Could not open a terminal to sign in: ${r.stderr.trim() || `exit ${String(r.code)}`}`, {
      scope: 'llm',
      retryable: true,
      at: d.now(),
    });
  }
  return script;
}
