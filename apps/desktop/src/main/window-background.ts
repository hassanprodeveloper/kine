// Window paint colour before the renderer loads. Main cannot read CSS, so these mirror `--bg` in
// docs/kine-system-design-handoff/design/tokens/tokens.css; window-background.test.ts asserts they match.
export type WindowTheme = 'dark' | 'light';

export const WINDOW_BACKGROUND: Readonly<Record<WindowTheme, string>> = {
  dark: '#121212',
  light: '#faf9f7',
};

/** The background for a saved theme; dark when none is saved. */
export function windowBackground(theme?: WindowTheme | null): string {
  return WINDOW_BACKGROUND[theme ?? 'dark'];
}

/** BrowserWindow option fragment so the first frame is never white. */
export function windowBackgroundOptions(theme?: WindowTheme | null): { backgroundColor: string } {
  return { backgroundColor: windowBackground(theme) };
}

/** Builds the window with the theme background merged in; index.ts createWindow goes through this. */
export function createWindowWithBackground<W, O extends object>(
  Ctor: new (options: O & { backgroundColor: string }) => W,
  options: O,
  theme?: WindowTheme | null,
): W {
  return new Ctor({ ...options, ...windowBackgroundOptions(theme) });
}
