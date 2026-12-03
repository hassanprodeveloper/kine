import { describe, expect, it } from 'vitest';
import { initTheme, resolveTheme, setThemeOverride, THEME_STORAGE_KEY, type ThemeEnv } from './theme';

function env(prefersDark: boolean, stored: string | null = null) {
  const data = new Map<string, string>(stored === null ? [] : [[THEME_STORAGE_KEY, stored]]);
  const listeners = new Set<() => void>();
  const media = {
    matches: prefersDark,
    addEventListener: (_: string, cb: () => void) => void listeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => void listeners.delete(cb),
  };
  const root = { dataset: {} as Record<string, string> } as unknown as HTMLElement;
  const e: ThemeEnv = {
    root,
    media: media as unknown as ThemeEnv['media'],
    storage: {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    },
  };
  return { e, media, listeners, data, theme: () => root.dataset['theme'] };
}

describe('theme (G7)', () => {
  it('follows the OS when no override is stored', () => {
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme(null, false)).toBe('light');
    const t = env(false);
    initTheme(t.e);
    expect(t.theme()).toBe('light');
    t.media.matches = true;
    t.listeners.forEach((cb) => cb());
    expect(t.theme()).toBe('dark');
  });

  it('a stored override wins over the OS and survives a restart', () => {
    const t = env(true);
    initTheme(t.e);
    setThemeOverride(t.e, 'light');
    expect(t.theme()).toBe('light');
    expect(t.data.get(THEME_STORAGE_KEY)).toBe('light');
    const restarted = env(true, 'light');
    initTheme(restarted.e);
    expect(restarted.theme()).toBe('light');
  });

  it('clearing the override returns to the OS setting; junk values are ignored', () => {
    const t = env(true, 'light');
    setThemeOverride(t.e, null);
    expect(t.theme()).toBe('dark');
    const junk = env(false, 'purple');
    initTheme(junk.e);
    expect(junk.theme()).toBe('light');
  });
});
