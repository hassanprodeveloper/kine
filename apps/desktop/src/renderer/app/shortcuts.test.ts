// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { kineStore } from '../store';
import { isSettingsShortcut, useSettingsShortcut } from './shortcuts';

const key = (o: Partial<Parameters<typeof isSettingsShortcut>[0]> = {}) => ({ key: ',', code: 'Comma', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, repeat: false, ...o });

const press = (o: KeyboardEventInit = { key: ',', code: 'Comma', ctrlKey: true }) => {
  const e = new KeyboardEvent('keydown', { ...o, cancelable: true, bubbles: true });
  window.dispatchEvent(e);
  return e;
};
const setScreen = (screen: 'home' | 'project' | 'onboarding') => kineStore.setState((s) => ({ ui: { ...s.ui, screen } }));

afterEach(() => { cleanup(); document.body.innerHTML = ''; });

describe('isSettingsShortcut (DUX20)', () => {
  it('⌘+, on mac only', () => {
    expect(isSettingsShortcut(key({ metaKey: true }), true)).toBe(true);
    expect(isSettingsShortcut(key({ metaKey: true }), false)).toBe(false);
  });
  it('Ctrl+, on Windows only', () => {
    expect(isSettingsShortcut(key({ ctrlKey: true }), false)).toBe(true);
    expect(isSettingsShortcut(key({ ctrlKey: true }), true)).toBe(false);
  });
  it('false with Shift, Alt or repeat', () => {
    for (const o of [{ shiftKey: true }, { altKey: true }, { repeat: true }]) {
      expect(isSettingsShortcut(key({ metaKey: true, ...o }), true)).toBe(false);
      expect(isSettingsShortcut(key({ ctrlKey: true, ...o }), false)).toBe(false);
    }
  });
});

describe('useSettingsShortcut (DUX20)', () => {
  it('opens Settings from home and project', () => {
    renderHook(() => useSettingsShortcut());
    for (const from of ['home', 'project'] as const) {
      setScreen(from);
      const e = press();
      expect(kineStore.getState().ui.screen).toBe('settings');
      expect(e.defaultPrevented).toBe(true);
    }
  });
  it('does nothing on onboarding', () => {
    renderHook(() => useSettingsShortcut());
    setScreen('onboarding');
    press();
    expect(kineStore.getState().ui.screen).toBe('onboarding');
  });
  it('does nothing while a dialog is open', () => {
    renderHook(() => useSettingsShortcut());
    setScreen('home');
    const d = document.createElement('div');
    d.setAttribute('role', 'dialog');
    document.body.appendChild(d);
    press();
    expect(kineStore.getState().ui.screen).toBe('home');
  });
});
