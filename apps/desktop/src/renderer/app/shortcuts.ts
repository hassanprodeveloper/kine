// App-wide keys (DUX20, F3): ⌘, on macOS and Ctrl+, elsewhere open Settings. No app menu entry (A-U9-1).
import { useEffect } from 'react';
import { isMacPlatform } from '../canvas/live/keys';
import { kineStore, openDestination } from '../store';

type SettingsKeyEvent = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'repeat'>;

export function isSettingsShortcut(e: SettingsKeyEvent, mac: boolean = isMacPlatform()): boolean {
  if (e.key !== ',' && e.code !== 'Comma') return false;
  if (e.altKey || e.shiftKey || e.repeat) return false;
  return mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

export function useSettingsShortcut(): void {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (!isSettingsShortcut(e)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') !== null) return;
      const screen = kineStore.getState().ui.screen;
      if (screen === 'onboarding' || screen === 'settings') return;
      e.preventDefault();
      openDestination('settings');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
