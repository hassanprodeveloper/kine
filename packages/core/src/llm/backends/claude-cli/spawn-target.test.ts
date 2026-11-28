import { describe, expect, it } from 'vitest';
import { KineErrorException } from '../../../errors';
import { spawnTarget } from './spawn-target';

describe('spawnTarget (Q-1-67)', () => {
  it('wraps .cmd and .bat (any case) in cmd.exe on win32', () => {
    expect(spawnTarget('win32', 'C:\\n\\claude.cmd', ['--version'])).toEqual({
      file: 'cmd.exe',
      args: ['/d', '/s', '/c', '""C:\\n\\claude.cmd" --version"'],
      windowsVerbatimArguments: true,
    });
    expect(spawnTarget('win32', 'C:\\n\\CLAUDE.BAT', ['--help']).file).toBe('cmd.exe');
  });
  it('a path with a space becomes one quoted argument and sets the verbatim flag', () => {
    const t = spawnTarget('win32', 'C:\\Program Files\\n\\claude.cmd', ['auth', 'status']);
    expect(t.args).toEqual(['/d', '/s', '/c', '""C:\\Program Files\\n\\claude.cmd" auth status"']);
    expect(t.windowsVerbatimArguments).toBe(true);
  });
  it('rejects batch paths with shell metacharacters', () => {
    for (const ch of ['&', '|', '<', '>', '^', '%', '!', '"', '(', ')', ';', '\n']) {
      expect(() => spawnTarget('win32', `C:\\a${ch}b\\claude.cmd`, ['--version'])).toThrow(KineErrorException);
    }
  });
  it('spawns .exe directly and leaves POSIX paths unchanged', () => {
    expect(spawnTarget('win32', 'C:\\x\\claude.exe', ['--help'])).toEqual({ file: 'C:\\x\\claude.exe', args: ['--help'] });
    expect(spawnTarget('darwin', '/x/claude.cmd', ['--version'])).toEqual({ file: '/x/claude.cmd', args: ['--version'] });
  });
  it('throws internal on an unsafe arg', () => {
    for (const bad of ['a b', '&calc', '%PATH%', '"x"', '']) {
      try {
        spawnTarget('win32', 'C:\\n\\claude.cmd', [bad]);
        expect.unreachable();
      } catch (e) {
        expect((e as KineErrorException).kine.code).toBe('internal');
      }
    }
  });
  it('throws internal on a relative batch path', () => {
    expect(() => spawnTarget('win32', 'claude.cmd', ['--version'])).toThrow(KineErrorException);
  });

  describe('test-build script route (Q-1-113)', () => {
    const SCRIPT = 'D:\\a\\kine\\tooling\\fake-claude\\claude.mjs';
    it('runs a .mjs/.js path through the script host with no cmd.exe, on any platform', () => {
      for (const platform of ['win32', 'darwin'] as const) {
        const t = spawnTarget(platform, SCRIPT, ['-p', '--tools', ''], 'C:\\node.exe');
        expect(t).toEqual({ file: 'C:\\node.exe', args: [SCRIPT, '-p', '--tools', ''], env: { ELECTRON_RUN_AS_NODE: '1' } });
      }
      expect(spawnTarget('win32', 'x.JS', ['--version'], 'node').file).toBe('node');
    });
    it('without a script host (release builds) a script path is an ordinary file path', () => {
      expect(spawnTarget('win32', SCRIPT, ['--version'])).toEqual({ file: SCRIPT, args: ['--version'] });
      expect(spawnTarget('darwin', '/x/claude.mjs', ['--help'])).toEqual({ file: '/x/claude.mjs', args: ['--help'] });
    });
    it('the host never changes how .cmd and .exe are spawned', () => {
      expect(spawnTarget('win32', 'C:\\n\\claude.cmd', ['--version'], 'node').file).toBe('cmd.exe');
      expect(spawnTarget('win32', 'C:\\x\\claude.exe', ['--help'], 'node')).toEqual({ file: 'C:\\x\\claude.exe', args: ['--help'] });
    });
  });
});
