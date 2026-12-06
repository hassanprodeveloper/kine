// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { dialogOpen, dialogOrMenuOpen } from './overlayOpen';

const docWith = (html: string): Document => {
  const d = document.implementation.createHTMLDocument('t');
  d.body.innerHTML = html;
  return d;
};

describe('overlayOpen', () => {
  it('dialogOpen is true only for role=dialog', () => {
    expect(dialogOpen(docWith('<div role="dialog"></div>'))).toBe(true);
    expect(dialogOpen(docWith(''))).toBe(false);
    expect(dialogOpen(docWith('<div role="alertdialog"></div>'))).toBe(false);
    expect(dialogOpen(docWith('<div role="menu"></div>'))).toBe(false);
  });
  it('dialogOrMenuOpen is true for dialog or menu, not alertdialog', () => {
    expect(dialogOrMenuOpen(docWith('<div role="dialog"></div>'))).toBe(true);
    expect(dialogOrMenuOpen(docWith('<div role="menu"></div>'))).toBe(true);
    expect(dialogOrMenuOpen(docWith(''))).toBe(false);
    expect(dialogOrMenuOpen(docWith('<div role="alertdialog"></div>'))).toBe(false);
  });
});
