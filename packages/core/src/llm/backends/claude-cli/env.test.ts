import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { STRIPPED_AUTH_ENV, childEnv } from './env';

describe('childEnv (08 §3, DL-28)', () => {
  const base = { PATH: '/bin', HOME: '/h', LANG: 'C' };

  it('is exactly the names in the 08 §3 "Strip auth overrides" row, without CLAUDE_CONFIG_DIR (Q-1-78)', () => {
    const spec = readFileSync(fileURLToPath(new URL('../../../../../../docs/spec/08-llm-backends.md', import.meta.url)), 'utf8');
    const row = spec.split('\n').find((l) => l.startsWith('| Strip auth overrides'))!;
    const seg = row.slice(row.indexOf('ranked above'), row.indexOf('`CLAUDE_CONFIG_DIR` is not stripped'));
    const names = [...new Set([...seg.matchAll(/`([A-Z][A-Z0-9_]+)`/g)].map((m) => m[1]!))];
    expect(names.length).toBeGreaterThan(40);
    expect([...STRIPPED_AUTH_ENV]).toEqual(names);
    expect(STRIPPED_AUTH_ENV).not.toContain('CLAUDE_CONFIG_DIR');
  });

  it('deletes every listed key (not blanked) while CLAUDE_CONFIG_DIR and unrelated vars survive', () => {
    const keep = { PATH: '/bin', HOME: '/h', CLAUDE_CONFIG_DIR: '/user/login', ANTHROPIC_UNLISTED_THING: 'x', AWS_REGION: 'eu' };
    const env = childEnv({ configDir: '' }, { ...keep, ...Object.fromEntries(STRIPPED_AUTH_ENV.map((k) => [k, 'secret'])) });
    for (const k of STRIPPED_AUTH_ENV) expect(Object.keys(env)).not.toContain(k);
    expect(env).toEqual(keep);
  });

  it('removes every stripped variable, always', () => {
    const dirty = { ...base, ...Object.fromEntries(STRIPPED_AUTH_ENV.map((k) => [k, 'x'])) };
    const env = childEnv({ configDir: '' }, dirty);
    for (const k of STRIPPED_AUTH_ENV) expect(env).not.toHaveProperty(k);
    expect(env).toEqual(base);
  });

  it('adds nothing but KINE_RUN_ID, and only when a run id is given', () => {
    expect(childEnv({ configDir: '' }, base)).toEqual(base);
    expect(childEnv({ configDir: '' }, base, { runId: 'run1' })).toEqual({ ...base, KINE_RUN_ID: 'run1' });
  });

  it('sets CLAUDE_CONFIG_DIR only when configDir is set', () => {
    expect(childEnv({ configDir: '' }, base)).not.toHaveProperty('CLAUDE_CONFIG_DIR');
    expect(childEnv({ configDir: '/c' }, base).CLAUDE_CONFIG_DIR).toBe('/c');
  });

  it('drops undefined values and does not mutate the base', () => {
    const b = { A: '1', B: undefined, ANTHROPIC_API_KEY: 'k' };
    const env = childEnv({ configDir: '' }, b);
    expect(env).toEqual({ A: '1' });
    expect(b.ANTHROPIC_API_KEY).toBe('k');
  });

  it('win32 matches every listed name in any case', () => {
    const lower = Object.fromEntries(STRIPPED_AUTH_ENV.map((k) => [k.toLowerCase(), 'x']));
    expect(childEnv({ configDir: '' }, { Path: 'p', ...lower }, { platform: 'win32' })).toEqual({ Path: 'p' });
  });

  it('matches the strip list case-insensitively on win32 only', () => {
    const base2 = { Path: 'C:\\x', Anthropic_Api_Key: 'k', claude_code_use_bedrock: '1' };
    expect(childEnv({ configDir: '' }, base2, { platform: 'win32' })).toEqual({ Path: 'C:\\x' });
    expect(childEnv({ configDir: '' }, base2, { platform: 'darwin' })).toEqual(base2);
  });

  it('on win32 an inherited CLAUDE_CONFIG_DIR of another case is replaced, not duplicated', () => {
    const env = childEnv({ configDir: 'D:\\c' }, { Claude_Config_Dir: 'old', A: '1' }, { platform: 'win32' });
    expect(Object.keys(env).filter((k) => k.toLowerCase() === 'claude_config_dir')).toEqual(['CLAUDE_CONFIG_DIR']);
    expect(env.CLAUDE_CONFIG_DIR).toBe('D:\\c');
  });
});
