// Theme (DL-48, behavior G7): `data-theme` on <html>. Defaults to the OS setting; a stored user override wins.

export type Theme = 'dark' | 'light';

/** Where the user's override lives (renderer-local; no project or app.db format changes). */
export const THEME_STORAGE_KEY = 'kine.theme';

export interface ThemeEnv {
  readonly root: HTMLElement;
  readonly media: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>;
  readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
}

function readOverride(storage: ThemeEnv['storage']): Theme | null {
  try {
    const v = storage?.getItem(THEME_STORAGE_KEY);
    return v === 'dark' || v === 'light' ? v : null;
  } catch {
    return null;
  }
}

/** The theme to show: the stored override, else the OS preference. */
export function resolveTheme(override: Theme | null, osPrefersDark: boolean): Theme {
  return override ?? (osPrefersDark ? 'dark' : 'light');
}

/** Applies the theme now and follows OS changes while no override is stored. Returns a disposer. */
export function initTheme(env: ThemeEnv): () => void {
  const apply = (): void => {
    env.root.dataset['theme'] = resolveTheme(readOverride(env.storage), env.media.matches);
  };
  apply();
  env.media.addEventListener('change', apply);
  return () => env.media.removeEventListener('change', apply);
}

/** Stores (or clears, with null) the user's override and applies it. */
export function setThemeOverride(env: ThemeEnv, theme: Theme | null): void {
  try {
    if (theme === null) env.storage?.removeItem(THEME_STORAGE_KEY);
    else env.storage?.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // storage unavailable: the choice applies for this session only
  }
  env.root.dataset['theme'] = resolveTheme(theme, env.media.matches);
}

/** The browser environment of the renderer. */
export function browserThemeEnv(): ThemeEnv {
  let storage: ThemeEnv['storage'] = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  return { root: document.documentElement, media: window.matchMedia('(prefers-color-scheme: dark)'), storage };
}
