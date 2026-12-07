import { describe, expect, it } from 'vitest';
import { actionForKey, isMacPlatform, isTypingTarget, shortcutCaps } from './keys';

const ev = (o: Partial<Parameters<typeof actionForKey>[0]>) => ({ key: '', code: '', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, ...o });

describe('canvas keys (C2)', () => {
  it('binds ⇧1 only (DL-72: V and H are gone)', () => {
    expect(actionForKey(ev({ key: 'v' }))).toBeNull();
    expect(actionForKey(ev({ key: 'H' }))).toBeNull();
    expect(actionForKey(ev({ key: '!', code: 'Digit1', shiftKey: true }))).toBe('fit');
    expect(actionForKey(ev({ key: 'n' }))).toBeNull();
    expect(actionForKey(ev({ key: 'k', metaKey: true }))).toBeNull();
    expect(actionForKey(ev({ key: 'k', ctrlKey: true }))).toBeNull();
    expect(actionForKey(ev({ key: 'v', metaKey: true }))).toBeNull();
    expect(actionForKey(ev({ key: '1', code: 'Digit1' }))).toBeNull();
  });
  it('binds ⇧T to tidy (DL-74)', () => {
    expect(actionForKey(ev({ key: 'T', code: 'KeyT', shiftKey: true }))).toBe('tidy');
    expect(actionForKey(ev({ key: 't', code: 'KeyT' }))).toBeNull();
    expect(actionForKey(ev({ key: 'T', code: 'KeyT', shiftKey: true, metaKey: true }))).toBeNull();
    expect(shortcutCaps('tidy', true)).toEqual(['⇧', 'T']);
  });
  it('binds ⌘/Ctrl+Z to undo and ⇧⌘/Ctrl+Shift+Z to redo', () => {
    expect(actionForKey(ev({ key: 'z', code: 'KeyZ', metaKey: true }))).toBe('undo');
    expect(actionForKey(ev({ key: 'z', code: 'KeyZ', ctrlKey: true }))).toBe('undo');
    expect(actionForKey(ev({ key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true }))).toBe('redo');
    expect(actionForKey(ev({ key: 'Z', code: 'KeyZ', metaKey: true, shiftKey: true }))).toBe('redo');
    expect(actionForKey(ev({ key: 'z', code: 'KeyZ' }))).toBeNull();
    expect(actionForKey(ev({ key: 'z', code: 'KeyZ', metaKey: true, altKey: true }))).toBeNull();
  });
  it('shows symbols on macOS and words on Windows', () => {
    expect(shortcutCaps('fit', true)).toEqual(['⇧', '1']);
    expect(shortcutCaps('fit', false)).toEqual(['Shift', '1']);
    expect(isMacPlatform('MacIntel')).toBe(true);
    expect(isMacPlatform('Win32')).toBe(false);
  });
  it('ignores typing targets', () => {
    expect(isTypingTarget({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV' } as unknown as EventTarget)).toBe(false);
  });
});
