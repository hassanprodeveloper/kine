import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createWindowWithBackground, WINDOW_BACKGROUND, windowBackground, windowBackgroundOptions } from './window-background';

const tokens = readFileSync(path.resolve(import.meta.dirname, '../../../../docs/kine-system-design-handoff/design/tokens/tokens.css'), 'utf8');

function bg(selector: RegExp): string {
  const block = selector.exec(tokens)?.[1] ?? '';
  return /--bg:\s*(#[0-9a-fA-F]{6})/.exec(block)?.[1]?.toLowerCase() ?? '';
}

describe('window background', () => {
  it('matches --bg in tokens.css for both themes', () => {
    expect(WINDOW_BACKGROUND.dark).toBe(bg(/:root, \[data-theme="dark"\] \{([^}]*)\}/));
    expect(WINDOW_BACKGROUND.light).toBe(bg(/\[data-theme="light"\] \{([^}]*)\}/));
  });
  it('is dark with no saved theme', () => {
    expect(windowBackground()).toBe(WINDOW_BACKGROUND.dark);
    expect(windowBackground(null)).toBe(WINDOW_BACKGROUND.dark);
    expect(windowBackground('light')).toBe(WINDOW_BACKGROUND.light);
  });
  it('yields the BrowserWindow backgroundColor option', () => {
    expect(windowBackgroundOptions()).toEqual({ backgroundColor: WINDOW_BACKGROUND.dark });
  });
  it('createWindow passes backgroundColor to the (stubbed) BrowserWindow', () => {
    class Stub {
      constructor(public readonly options: Record<string, unknown>) {}
    }
    const win = createWindowWithBackground(Stub, { minWidth: 1100 }, 'light');
    expect(win.options).toEqual({ minWidth: 1100, backgroundColor: WINDOW_BACKGROUND.light });
    expect(createWindowWithBackground(Stub, {}).options['backgroundColor']).toBe(WINDOW_BACKGROUND.dark);
  });
});
