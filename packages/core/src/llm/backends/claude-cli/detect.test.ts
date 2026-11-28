import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { ProcessRunner, SpawnOptions, SpawnResult } from '../../../host/ports';
import { MIN_VERSION, detectClaudeCli, isBelowMinimum, parseVersion, type DetectDeps } from './detect';

const help = readFileSync(
  fileURLToPath(new URL('../../../../test/fixtures/claude-cli/help-2.1.330.txt', import.meta.url)),
  'utf8',
);

type Call = { file: string; args: string[]; opts: SpawnOptions };
type Handler = (c: Call) => Partial<SpawnResult> | undefined;

function fakeRunner(handler: Handler): ProcessRunner & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    spawn(file, args, opts) {
      const c = { file, args, opts };
      calls.push(c);
      const r = handler(c) ?? { code: 1 };
      return Promise.resolve({ code: 0, signal: null, stdout: '', stderr: '', ...r });
    },
  };
}

const CLAUDE = '/found/claude';
/** Handler answering `--version` and `--help` for any binary, plus whatever `extra` handles first. */
const withCli =
  (version: string, helpText: string, extra: Handler = () => undefined): Handler =>
  (c) => {
    const e = extra(c);
    if (e) return e;
    if (c.args[0] === '--version') return { stdout: `${version} (Claude Code)\n` };
    if (c.args[0] === '--help') return { stdout: helpText };
    return undefined;
  };

function deps(over: Partial<DetectDeps> & { runner: ProcessRunner }): DetectDeps {
  let t = 1000;
  return {
    platform: 'darwin',
    home: '/home/u',
    env: { SHELL: '/bin/zsh' },
    overridePath: '',
    fileExists: () => false,
    now: () => (t += 10),
    ...over,
  };
}

describe('version helpers', () => {
  it('parses ^(\\d+\\.\\d+\\.\\d+)', () => {
    expect(parseVersion('2.1.330 (Claude Code)\n')).toBe('2.1.330');
    expect(parseVersion('claude 2.1.330')).toBeNull();
    expect(parseVersion('')).toBeNull();
  });
  it('compares against the 2.1.330 minimum numerically', () => {
    expect(MIN_VERSION).toBe('2.1.330');
    expect(isBelowMinimum('2.1.329')).toBe(true);
    expect(isBelowMinimum('2.0.999')).toBe(true);
    expect(isBelowMinimum('2.1.330')).toBe(false);
    expect(isBelowMinimum('2.1.1000')).toBe(false);
    expect(isBelowMinimum('3.0.0')).toBe(false);
  });
});

describe('detectClaudeCli order (macOS)', () => {
  it('1. override wins over everything', async () => {
    const runner = fakeRunner(withCli('2.1.330', help));
    const s = await detectClaudeCli(
      deps({ runner, overridePath: '/ovr/claude', fileExists: (p) => p === '/ovr/claude' }),
    );
    expect(s).toMatchObject({ status: 'installed', source: 'override', path: '/ovr/claude', version: '2.1.330' });
    expect(runner.calls.map((c) => c.file)).toEqual(['/ovr/claude', '/ovr/claude']);
  });

  it('2. login shell when the override is unset; stdout last line wins over noise', async () => {
    const runner = fakeRunner(
      withCli('2.1.330', help, (c) =>
        c.file === '/bin/zsh'
          ? { stdout: 'Welcome to zsh\nsome banner\n/found/claude\n' }
          : undefined,
      ),
    );
    const s = await detectClaudeCli(deps({ runner, fileExists: (p) => p === CLAUDE }));
    expect(s).toMatchObject({ status: 'installed', source: 'login-shell', path: CLAUDE });
    const shell = runner.calls[0]!;
    expect(shell.file).toBe('/bin/zsh');
    expect(shell.args).toEqual(['-ilc', 'command -v claude']);
    expect(shell.opts.timeoutMs).toBe(5000);
  });

  it('a missing override file falls through to the login shell', async () => {
    const runner = fakeRunner(withCli('2.1.330', help, (c) => (c.file === '/bin/zsh' ? { stdout: `${CLAUDE}\n` } : undefined)));
    const s = await detectClaudeCli(deps({ runner, overridePath: '/ovr/gone', fileExists: (p) => p === CLAUDE }));
    expect(s.source).toBe('login-shell');
    expect(s.overrideIgnored).toBe(true);
  });

  it('a relative override is ignored and flagged, even if it exists', async () => {
    const runner = fakeRunner(withCli('2.1.330', help, (c) => (c.file === '/bin/zsh' ? { stdout: `${CLAUDE}\n` } : undefined)));
    const s = await detectClaudeCli(
      deps({ runner, overridePath: 'bin/claude', fileExists: (p) => p === CLAUDE || p === 'bin/claude' }),
    );
    expect(s).toMatchObject({ source: 'login-shell', overrideIgnored: true });
  });

  it('a Windows override must be absolute for win32', async () => {
    const runner = fakeRunner(withCli('2.1.330', help));
    const ok = await detectClaudeCli(
      deps({ runner, platform: 'win32', overridePath: 'C:\\x\\claude.exe', fileExists: (p) => p === 'C:\\x\\claude.exe' }),
    );
    expect(ok).toMatchObject({ source: 'override', overrideIgnored: false });
  });

  it('an unset override is not flagged as ignored', async () => {
    const runner = fakeRunner(() => undefined);
    expect((await detectClaudeCli(deps({ runner }))).overrideIgnored).toBe(false);
  });

  it('an invalid override with nothing else found is not_installed + overrideIgnored', async () => {
    const runner = fakeRunner(() => undefined);
    const s = await detectClaudeCli(deps({ runner, overridePath: 'rel/claude' }));
    expect(s).toMatchObject({ status: 'not_installed', overrideIgnored: true });
  });

  it('login shell timeout (killed, no output) falls through to known paths', async () => {
    const runner = fakeRunner(
      withCli('2.1.330', help, (c) =>
        c.file === '/bin/zsh' ? { code: null, signal: 'SIGTERM', stdout: '/found/claude\n' } : undefined,
      ),
    );
    const s = await detectClaudeCli(deps({ runner, fileExists: (p) => p === '/opt/homebrew/bin/claude' }));
    expect(s).toMatchObject({ source: 'known-path', path: '/opt/homebrew/bin/claude' });
  });

  it('login shell result that does not exist is ignored', async () => {
    const runner = fakeRunner(withCli('2.1.330', help, (c) => (c.file === '/bin/zsh' ? { stdout: '/nope/claude\n' } : undefined)));
    const s = await detectClaudeCli(deps({ runner, fileExists: (p) => p === '/usr/local/bin/claude' }));
    expect(s).toMatchObject({ source: 'known-path', path: '/usr/local/bin/claude' });
  });

  it('3. known paths in order: ~/.local/bin, homebrew, /usr/local, then npm prefix -g', async () => {
    const checked: string[] = [];
    const runner = fakeRunner(
      withCli('2.1.330', help, (c) => (c.file === 'npm' ? { stdout: '/npm-global\n' } : undefined)),
    );
    const s = await detectClaudeCli(
      deps({
        runner,
        fileExists: (p) => {
          checked.push(p);
          return p === '/npm-global/bin/claude';
        },
      }),
    );
    expect(checked.filter((p) => p.endsWith('/claude'))).toEqual([
      '/home/u/.local/bin/claude',
      '/opt/homebrew/bin/claude',
      '/usr/local/bin/claude',
      '/npm-global/bin/claude',
    ]);
    expect(runner.calls.find((c) => c.file === 'npm')!.args).toEqual(['prefix', '-g']);
    expect(s).toMatchObject({ source: 'known-path', path: '/npm-global/bin/claude' });
  });

  it('~/.local/bin wins the known-path step', async () => {
    const runner = fakeRunner(withCli('2.1.330', help));
    const s = await detectClaudeCli(deps({ runner, fileExists: (p) => p === '/home/u/.local/bin/claude' }));
    expect(s.path).toBe('/home/u/.local/bin/claude');
  });

  it('nothing found -> not_installed with no version', async () => {
    const runner = fakeRunner(() => undefined);
    const s = await detectClaudeCli(deps({ runner }));
    expect(s).toMatchObject({ backend: 'claude-cli', status: 'not_installed', version: null, path: null, source: null });
    expect(s.elapsedMs).toBeGreaterThan(0);
  });
});

describe('detectClaudeCli order (Windows)', () => {
  const win = (over: Partial<DetectDeps> & { runner: ProcessRunner }) =>
    deps({ platform: 'win32', home: 'C:\\Users\\u', env: { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, ...over });

  it('where.exe claude first line wins before known paths', async () => {
    const runner = fakeRunner(
      withCli('2.1.330', help, (c) =>
        c.file === 'where.exe' ? { stdout: 'C:\\a\\claude.exe\r\nC:\\b\\claude.exe\r\n' } : undefined,
      ),
    );
    const s = await detectClaudeCli(win({ runner, fileExists: (p) => p === 'C:\\a\\claude.exe' }));
    expect(s).toMatchObject({ source: 'where', path: 'C:\\a\\claude.exe' });
    expect(runner.calls[0]).toMatchObject({ file: 'where.exe', args: ['claude'] });
  });

  it('known paths: %USERPROFILE%\\.local\\bin\\claude.exe then %APPDATA%\\npm\\claude.cmd', async () => {
    const checked: string[] = [];
    const runner = fakeRunner(withCli('2.1.330', help));
    const s = await detectClaudeCli(
      win({
        runner,
        fileExists: (p) => {
          checked.push(p);
          return p === 'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd';
        },
      }),
    );
    expect(checked).toEqual([
      'C:\\Users\\u\\.local\\bin\\claude.exe',
      'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd',
    ]);
    expect(s.source).toBe('known-path');
  });
});

describe('detectClaudeCli Windows .cmd (Q-1-67)', () => {
  it('runs version and help through cmd.exe /d /s /c for a .cmd path', async () => {
    const cmd = 'C:\\Users\\u\\AppData\\Roaming\\npm\\claude.cmd';
    const runner = fakeRunner((c) => {
      if (c.file !== 'cmd.exe') return undefined;
      if (c.args.at(-1)?.endsWith('--version"')) return { stdout: '2.1.330\n' };
      if (c.args.at(-1)?.endsWith('--help"')) return { stdout: help };
      return undefined;
    });
    const s = await detectClaudeCli(
      deps({ runner, platform: 'win32', home: 'C:\\Users\\u', env: { APPDATA: 'C:\\Users\\u\\AppData\\Roaming' }, fileExists: (p) => p === cmd }),
    );
    expect(s).toMatchObject({ status: 'installed', path: cmd, source: 'known-path' });
    const cmdCalls = runner.calls.filter((c) => c.file === 'cmd.exe');
    expect(cmdCalls.map((c) => c.args)).toEqual([
      ['/d', '/s', '/c', `""${cmd}" --version"`],
      ['/d', '/s', '/c', `""${cmd}" --help"`],
    ]);
    expect(cmdCalls.every((c) => c.opts.windowsVerbatimArguments === true)).toBe(true);
  });
});

describe('detectClaudeCli unsafe batch path', () => {
  it('maps a metacharacter path to outdated with a hint, never rejecting', async () => {
    const bad = 'C:\\a&b\\claude.cmd';
    const runner = fakeRunner(() => undefined);
    const s = await detectClaudeCli(
      deps({ runner, platform: 'win32', overridePath: bad, fileExists: (p) => p === bad }),
    );
    expect(s).toMatchObject({ status: 'outdated', path: bad });
    expect(s.hint).toMatch(/metacharacters/);
    expect(runner.calls).toEqual([]);
  });
});

describe('detectClaudeCli version and probe', () => {
  const found = (runner: ProcessRunner) =>
    detectClaudeCli(deps({ runner, overridePath: CLAUDE, fileExists: (p) => p === CLAUDE }));

  it('below the minimum -> outdated (llm_incompatible), whatever the help says', async () => {
    const s = await found(fakeRunner(withCli('2.1.329', help)));
    expect(s).toMatchObject({ status: 'outdated', version: '2.1.329', path: CLAUDE });
    expect(s.error?.code).toBe('llm_incompatible');
  });

  it('a help without --json-schema -> outdated and lists the missing flag', async () => {
    const s = await found(fakeRunner(withCli('2.1.330', help.replaceAll('--json-schema', '--xx'))));
    expect(s.status).toBe('outdated');
    expect(s.missingFlags).toEqual(['--json-schema']);
    expect(s.error?.code).toBe('llm_incompatible');
  });

  it('unparseable --version -> outdated with null version', async () => {
    const s = await found(fakeRunner(withCli('garbage', help)));
    expect(s).toMatchObject({ status: 'outdated', version: null });
  });

  it('a failing --help gives a distinct hint, not a flag list; status stays outdated', async () => {
    const s = await found(fakeRunner((c) => (c.args[0] === '--version' ? { stdout: '2.1.330\n' } : { code: 1 })));
    expect(s.status).toBe('outdated');
    expect(s.missingFlags).toEqual([]);
    expect(s.error?.message).toMatch(/did not respond to --help \(exit 1\)/);
  });

  it('a timed-out --version says Claude Code did not respond', async () => {
    const s = await found(fakeRunner(() => ({ code: null, signal: 'SIGTERM' })));
    expect(s.status).toBe('outdated');
    expect(s.error?.message).toMatch(/did not respond to --version.*SIGTERM/);
  });

  it('keeps the spawn error cause (EACCES) in hint and message', async () => {
    const runner: ProcessRunner = {
      spawn: () => Promise.reject(Object.assign(new Error('spawn /found/claude EACCES'), { code: 'EACCES' })),
    };
    const s = await found(runner);
    expect(s.status).toBe('outdated');
    expect(s.hint).toMatch(/^EACCES:/);
    expect(s.error?.message).toMatch(/could not run \/found\/claude: EACCES/);
  });

  it('2.1.330 with the fixture help -> installed', async () => {
    const s = await found(fakeRunner(withCli('2.1.330', help)));
    expect(s).toMatchObject({ status: 'installed', version: '2.1.330', missingFlags: [], source: 'override' });
    expect(s.error).toBeUndefined();
  });

  it('spawns with an argument array and no env override', async () => {
    const runner = fakeRunner(withCli('2.1.330', help));
    await found(runner);
    for (const c of runner.calls) expect(c.opts.env).toBeUndefined();
  });
});

describe('detectClaudeCli with a .mjs claude (Q-1-113)', () => {
  const MJS = 'D:\\kine\\tooling\\fake-claude\\claude.mjs';
  const base = { platform: 'win32' as const, overridePath: MJS, fileExists: (p: string) => p === MJS };
  it('test build (scriptHost set): spawns node with the script first, no cmd.exe', async () => {
    const runner = fakeRunner((c) => withCli(MIN_VERSION, help)({ ...c, args: c.args.slice(1) }));
    const s = await detectClaudeCli(deps({ ...base, scriptHost: 'C:\\node.exe', runner }));
    expect(s.status).toBe('installed');
    expect(runner.calls.map((c) => [c.file, c.args])).toEqual([
      ['C:\\node.exe', [MJS, '--version']],
      ['C:\\node.exe', [MJS, '--help']],
    ]);
    expect(runner.calls[0]?.opts.env).toMatchObject({ ELECTRON_RUN_AS_NODE: '1' });
  });
  it('release build (no scriptHost): the .mjs is a normal file, spawned directly, and fails on win32 as today', async () => {
    const runner = fakeRunner(() => undefined);
    const failing: ProcessRunner = {
      spawn: (file, args, opts) => {
        runner.calls.push({ file, args, opts });
        return Promise.reject(Object.assign(new Error('spawn UNKNOWN'), { code: 'UNKNOWN' }));
      },
    };
    const s = await detectClaudeCli(deps({ ...base, runner: failing }));
    expect(runner.calls[0]?.file).toBe(MJS);
    expect(s.status).toBe('outdated');
    expect(s.hint).toContain('UNKNOWN');
  });
});
