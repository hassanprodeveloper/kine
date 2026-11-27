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
});
