// Canvas keys (C2): V select, H hand, ⇧1 fit. Space held to pan is React Flow's default (CANVAS_FLOW_PROPS).
// ⌘K (Command) and N (add node) have no designed target (UNSPECIFIED §8): not bound, not shown.
export type CanvasKeyAction = 'select' | 'hand' | 'fit';

export const KEY_ACTIONS: readonly CanvasKeyAction[] = ['select', 'hand', 'fit'];

export function isMacPlatform(platform: string = typeof navigator === 'undefined' ? '' : navigator.platform): boolean {
  return /mac|iphone|ipad/i.test(platform);
}

/** The action a keydown triggers, or null. A modifier other than Shift on ⇧1, or any on V/H, never triggers. */
export function actionForKey(e: Pick<KeyboardEvent, 'key' | 'code' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat'>): CanvasKeyAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  if (e.shiftKey) return e.code === 'Digit1' ? 'fit' : null;
  const k = e.key.toLowerCase();
  return k === 'v' ? 'select' : k === 'h' ? 'hand' : null;
}

/** Key caps for a tooltip: symbols on macOS, words on Windows (Kbd.md). Ctrl replaces ⌘ there. */
export function shortcutCaps(action: CanvasKeyAction, mac: boolean = isMacPlatform()): string[] {
  if (action === 'select') return ['V'];
  if (action === 'hand') return ['H'];
  return [mac ? '⇧' : 'Shift', '1'];
}

/** A key typed into a field is not a canvas key. */
export function isTypingTarget(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (el === null || typeof el.tagName !== 'string') return false;
  return el.isContentEditable === true || /^(input|textarea|select)$/i.test(el.tagName);
}
