// Windows `.cmd`/`.bat` cannot be spawned with `shell:false` (EINVAL since Node's April 2024 fix), so they run
// through `cmd.exe /d /s /c <file> <args>`; the documented route, args stay constant and are validated (Q-1-67).
// UNVERIFIED on a real Windows machine (Q-1-67, S2.1 Windows NOT RUN)
import { posix, win32 } from 'node:path';
import { kineError } from '../../../errors';

const SAFE_ARG = /^[A-Za-z0-9._/=:-]+$/;
const UNSAFE_PATH = /[&|<>^%!"();\r\n]/;
const BATCH = /\.(cmd|bat)$/i;

const SCRIPT = /\.(mjs|js)$/i;

export interface SpawnTarget {
  file: string;
  args: string[];
  /** Extra child env for the test-build script route (`ELECTRON_RUN_AS_NODE`, so Electron's own binary runs as node). */
  env?: Record<string, string>;
  /** Set only for the cmd.exe wrapper (Q-1-70): the quoting below must reach cmd.exe untouched. */
  windowsVerbatimArguments?: boolean;
}

/** Resolve what to spawn for a claude binary path. Constant, trusted args only (detect/auth/probe calls). */
export function spawnTarget(platform: NodeJS.Platform, file: string, args: string[], scriptHost?: string): SpawnTarget {
  // Test builds only (`boot.testMode`, Q-1-113): a `.mjs`/`.js` stand-in for claude runs through node, so Windows e2e
  // never depends on the `.cmd` shim DL-39 makes detect-only. `scriptHost` is undefined in release builds, so this
  // route is never taken there and a script path is an ordinary file path (which win32 cannot spawn).
  if (scriptHost !== undefined && SCRIPT.test(file)) {
    return { file: scriptHost, args: [file, ...args], env: { ELECTRON_RUN_AS_NODE: '1' } };
  }
  if (platform !== 'win32' || !BATCH.test(file)) return { file, args };
  if (!win32.isAbsolute(file) && !posix.isAbsolute(file)) {
    throw kineError('internal', `refusing to spawn a relative batch path: ${file}`, { scope: 'llm' });
  }
  if (UNSAFE_PATH.test(file)) {
    throw kineError('internal', `refusing to run a batch path with shell metacharacters: ${file}`, { scope: 'llm' });
  }
  for (const a of args) {
    if (!SAFE_ARG.test(a)) {
      throw kineError('internal', `refusing to pass unsafe argument through cmd.exe: ${a}`, { scope: 'llm' });
    }
  }
  // /s strips the outer quotes, leaving `"<path>" <args>`; verbatim so Node adds no quoting of its own (Q-1-70).
  return {
    file: 'cmd.exe',
    args: ['/d', '/s', '/c', `""${file}" ${args.join(' ')}"`],
    windowsVerbatimArguments: true,
  };
}
