// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { ACTION_DEFAULT_KEYS, EDITOR_ACTIONS, actionForEditorKey, capsFor, type EditorAction } from './keymap';

type Ev = Parameters<typeof actionForEditorKey>[0];
const ev = (key: string, mods: Partial<Ev> = {}): Ev => ({ key, code: '', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null, ...mods });

const EXPECT: [string, Partial<Ev>, EditorAction][] = [
  [' ', {}, 'toggle-play'],
  ['ArrowRight', {}, 'frame-step-forward'],
  ['ArrowLeft', {}, 'frame-step-backward'],
  ['Home', {}, 'goto-start'],
  ['End', {}, 'goto-end'],
  ['=', {}, 'zoom-in'],
  ['+', { shiftKey: true }, 'zoom-in'],
  ['-', {}, 'zoom-out'],
  ['0', {}, 'zoom-fit'],
  ['s', {}, 'split'],
  ['q', {}, 'split-left'],
  ['w', {}, 'split-right'],
  ['Backspace', {}, 'delete-selected'],
  ['Delete', {}, 'delete-selected'],
  ['a', { metaKey: true }, 'select-all'],
  ['a', { ctrlKey: true }, 'select-all'],
  ['Escape', {}, 'deselect-all'],
  ['n', {}, 'toggle-snapping'],
  ['r', {}, 'toggle-ripple'],
  ['m', {}, 'toggle-marker'],
  ['k', {}, 'toggle-keyframe'],
  ['ArrowLeft', { altKey: true }, 'nudge-left'],
  ['ArrowRight', { altKey: true }, 'nudge-right'],
  ['ArrowLeft', { altKey: true, shiftKey: true }, 'nudge-left-10'],
  ['ArrowRight', { altKey: true, shiftKey: true }, 'nudge-right-10'],
  ['z', { metaKey: true }, 'undo'],
  ['z', { ctrlKey: true }, 'undo'],
  ['Z', { metaKey: true, shiftKey: true }, 'redo'],
  ['Z', { ctrlKey: true, shiftKey: true }, 'redo'],
];

describe('editor keymap (A-E1-8, A-E3-12)', () => {
  it.each(EXPECT)('%s %j maps to %s', (key, mods, action) => {
    expect(actionForEditorKey(ev(key, mods), false)).toBe(action);
  });

  it('every action has a label and at least one key, and every action is reached by the table above', () => {
    for (const a of EDITOR_ACTIONS) expect(ACTION_DEFAULT_KEYS[a].length).toBeGreaterThan(0);
    expect(new Set(EXPECT.map((e) => e[2]))).toEqual(new Set(EDITOR_ACTIONS));
  });

  it('no key maps to two actions', () => {
    const seen = new Map<string, EditorAction>();
    for (const a of EDITOR_ACTIONS)
      for (const b of ACTION_DEFAULT_KEYS[a]) {
        const id = `${b.mod ? 'mod+' : ''}${b.shift ? 'shift+' : ''}${b.alt ? 'alt+' : ''}${b.key}`;
        expect(seen.get(id), id).toBeUndefined();
        seen.set(id, a);
      }
  });

  it('ignores typing targets', () => {
    const input = document.createElement('input');
    expect(actionForEditorKey(ev('s', { target: input }), false)).toBeNull();
    expect(actionForEditorKey(ev('z', { metaKey: true, target: input }), false)).toBeNull();
  });

  it('Ctrl+Y is redo on non-mac only', () => {
    expect(actionForEditorKey(ev('y', { ctrlKey: true }), false)).toBe('redo');
    expect(actionForEditorKey(ev('y', { ctrlKey: true }), true)).toBeNull();
  });

  it('modifiers are exact', () => {
    expect(actionForEditorKey(ev('s', { metaKey: true }), true)).toBeNull();
    expect(actionForEditorKey(ev('s', { shiftKey: true }), false)).toBeNull();
    expect(actionForEditorKey(ev('ArrowLeft', { shiftKey: true }), false)).toBeNull();
    expect(actionForEditorKey(ev('z', { metaKey: true, altKey: true }), true)).toBeNull();
  });

  it('toggles ignore key repeat; steps and zoom repeat', () => {
    expect(actionForEditorKey(ev(' ', { repeat: true }), false)).toBeNull();
    expect(actionForEditorKey(ev('s', { repeat: true }), false)).toBeNull();
    expect(actionForEditorKey(ev('ArrowRight', { repeat: true }), false)).toBe('frame-step-forward');
    expect(actionForEditorKey(ev('=', { repeat: true }), false)).toBe('zoom-in');
  });

  it('capsFor gives symbols on mac and words elsewhere', () => {
    expect(capsFor('undo', true)).toEqual(['⌘', 'Z']);
    expect(capsFor('redo', true)).toEqual(['⇧', '⌘', 'Z']);
    expect(capsFor('undo', false)).toEqual(['Ctrl', 'Z']);
    expect(capsFor('split', false)).toEqual(['S']);
    expect(capsFor('nudge-right-10', true)).toEqual(['⌥', '⇧', '→']);
  });
});
