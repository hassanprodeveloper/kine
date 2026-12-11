// Editor keymap (E3-T05, A-E1-8, A-E3-12): every editor action, its label and default keys in one table. Reduced from upstream
// opencut-classic `actions/definitions.ts` (`ACTIONS`, `ACTION_DEFAULT_SHORTCUTS`) and `actions/keybinding.ts` (MIT, see THIRD_PARTY).
import { isMacPlatform, isTypingTarget } from '../../canvas/live/keys';

export const EDITOR_ACTIONS = [
  'toggle-play', 'frame-step-forward', 'frame-step-backward', 'goto-start', 'goto-end', 'zoom-in', 'zoom-out', 'zoom-fit',
  'split', 'split-left', 'split-right', 'delete-selected', 'select-all', 'deselect-all', 'toggle-snapping', 'toggle-ripple', 'toggle-marker', 'toggle-keyframe',
  'nudge-left', 'nudge-right', 'nudge-left-10', 'nudge-right-10', 'undo', 'redo'
] as const;
export type EditorAction = (typeof EDITOR_ACTIONS)[number];

export const ACTION_LABELS: Record<EditorAction, string> = {
  'toggle-play': 'Play or pause', 'frame-step-forward': 'Next frame', 'frame-step-backward': 'Previous frame', 'goto-start': 'Go to start', 'goto-end': 'Go to end',
  'zoom-in': 'Zoom in', 'zoom-out': 'Zoom out', 'zoom-fit': 'Fit', split: 'Split at playhead', 'split-left': 'Split and remove left', 'split-right': 'Split and remove right',
  'delete-selected': 'Delete', 'select-all': 'Select all', 'deselect-all': 'Deselect all', 'toggle-snapping': 'Snapping', 'toggle-ripple': 'Ripple', 'toggle-marker': 'Toggle marker at playhead', 'toggle-keyframe': 'Toggle keyframes at playhead',
  'nudge-left': 'Nudge left', 'nudge-right': 'Nudge right', 'nudge-left-10': 'Nudge left 10 frames', 'nudge-right-10': 'Nudge right 10 frames', undo: 'Undo', redo: 'Redo'
};

/** One key chord. `key` is `KeyboardEvent.key` (letters lower case); `mod` is ⌘ on macOS and Ctrl elsewhere (either is accepted, as the toolbar did). */
export interface Binding { key: string; mod?: boolean; shift?: boolean; alt?: boolean; nonMac?: boolean }

export const ACTION_DEFAULT_KEYS: Record<EditorAction, readonly Binding[]> = {
  'toggle-play': [{ key: ' ' }],
  'frame-step-forward': [{ key: 'ArrowRight' }],
  'frame-step-backward': [{ key: 'ArrowLeft' }],
  'goto-start': [{ key: 'Home' }],
  'goto-end': [{ key: 'End' }],
  'zoom-in': [{ key: '=' }, { key: '+', shift: true }],
  'zoom-out': [{ key: '-' }],
  'zoom-fit': [{ key: '0' }],
  split: [{ key: 's' }],
  'split-left': [{ key: 'q' }],
  'split-right': [{ key: 'w' }],
  'delete-selected': [{ key: 'Backspace' }, { key: 'Delete' }],
  'select-all': [{ key: 'a', mod: true }],
  'deselect-all': [{ key: 'Escape' }],
  'toggle-snapping': [{ key: 'n' }],
  'toggle-ripple': [{ key: 'r' }],
  'toggle-marker': [{ key: 'm' }],
  'toggle-keyframe': [{ key: 'k' }],
  'nudge-left': [{ key: 'ArrowLeft', alt: true }],
  'nudge-right': [{ key: 'ArrowRight', alt: true }],
  'nudge-left-10': [{ key: 'ArrowLeft', alt: true, shift: true }],
  'nudge-right-10': [{ key: 'ArrowRight', alt: true, shift: true }],
  undo: [{ key: 'z', mod: true }],
  redo: [{ key: 'z', mod: true, shift: true }, { key: 'y', mod: true, nonMac: true }]
};

/** Held keys that repeat: steps, zoom and nudges. Every other action fires once per press. */
const REPEATABLE = new Set<EditorAction>(['frame-step-forward', 'frame-step-backward', 'zoom-in', 'zoom-out', 'nudge-left', 'nudge-right', 'nudge-left-10', 'nudge-right-10']);

type KeyEvent = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat'> & { code?: string; target: EventTarget | null };

/** The action a keydown triggers, or null. Null inside a text field and on a repeat of a toggle; modifiers must match exactly. */
export function actionForEditorKey(e: KeyEvent, mac: boolean = isMacPlatform()): EditorAction | null {
  if (isTypingTarget(e.target)) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const mod = e.ctrlKey || e.metaKey;
  for (const action of EDITOR_ACTIONS) {
    for (const b of ACTION_DEFAULT_KEYS[action]) {
      if (b.key !== key || (b.nonMac === true && mac)) continue;
      if ((b.mod ?? false) !== mod || (b.alt ?? false) !== e.altKey || (b.shift ?? false) !== e.shiftKey) continue;
      return e.repeat && !REPEATABLE.has(action) ? null : action;
    }
  }
  return null;
}

const KEY_CAPS: Record<string, string> = { ' ': 'Space', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc' };

/** Key caps for a menu or tooltip: symbols on macOS, words elsewhere (Kbd.md). The first binding. */
export function capsFor(action: EditorAction, mac: boolean = isMacPlatform()): string[] {
  const b = ACTION_DEFAULT_KEYS[action][0]!;
  const caps: string[] = [];
  if (b.alt === true) caps.push(mac ? '⌥' : 'Alt');
  if (b.shift === true) caps.push(mac ? '⇧' : 'Shift');
  if (b.mod === true) caps.push(mac ? '⌘' : 'Ctrl');
  caps.push(b.key === 'Backspace' ? (mac ? '⌫' : 'Del') : (KEY_CAPS[b.key] ?? (b.key.length === 1 ? b.key.toUpperCase() : b.key)));
  return caps;
}

/** The caps as one string for a kit `Keyboard`: `⇧⌘Z` on macOS, `Shift+Ctrl+Z` elsewhere. */
export function capsText(action: EditorAction, mac: boolean = isMacPlatform()): string {
  return capsFor(action, mac).join(mac ? '' : '+');
}

/** Shift+F10 or the ContextMenu key opens the context menu (C27, A-E3-15; pattern `R/canvas/RootCanvas.tsx` `isMenuKey`). */
export function isMenuKey(e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');
}
