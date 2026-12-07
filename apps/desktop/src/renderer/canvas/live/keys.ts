// Canvas keys (C2, DL-72, DL-74): ⇧1 fit, ⇧T tidy up, ⌘/Ctrl+Z undo, ⇧⌘/Ctrl+Shift+Z redo (04 §9; the toolbar has Undo and Redo buttons too: DL-90 amended, A-V17-5). V and H are gone (Select and Hand were removed).
// ⌘K (Command) and N (add node) have no designed target (UNSPECIFIED §8): not bound, not shown.
export type CanvasKeyAction = 'fit' | 'tidy' | 'undo' | 'redo';

export const KEY_ACTIONS: readonly CanvasKeyAction[] = ['fit', 'tidy', 'undo', 'redo'];

export function isMacPlatform(platform: string = typeof navigator === 'undefined' ? '' : navigator.platform): boolean {
  return /mac|iphone|ipad/i.test(platform);
}

/** The action a keydown triggers, or null. A modifier other than Shift on ⇧1, never triggers. */
export function actionForKey(e: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat'>): CanvasKeyAction | null {
  if (e.altKey || e.repeat) return null;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') return e.shiftKey ? 'redo' : 'undo';
  if (e.ctrlKey || e.metaKey) return null;
  if (e.shiftKey) return e.code === 'Digit1' ? 'fit' : e.code === 'KeyT' ? 'tidy' : null;
  return null;
}

/** Key caps for a tooltip: symbols on macOS, words on Windows (Kbd.md). Ctrl replaces ⌘ there. */
export function shortcutCaps(action: CanvasKeyAction, mac: boolean = isMacPlatform()): string[] {
  if (action === 'undo') return [mac ? '⌘' : 'Ctrl', 'Z'];
  if (action === 'redo') return [mac ? '⇧' : 'Shift', mac ? '⌘' : 'Ctrl', 'Z'];
  return [mac ? '⇧' : 'Shift', action === 'tidy' ? 'T' : '1'];
}

/** A key typed into a field is not a canvas key. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (el === null || typeof el.tagName !== 'string') return false;
  return el.isContentEditable === true || /^(input|textarea|select)$/i.test(el.tagName);
}
