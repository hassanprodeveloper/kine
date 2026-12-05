import { describe, expect, it } from 'vitest';
import { homeScroll, saveHomeScroll } from './scroll-memory';

describe('Home scroll memory (F6)', () => {
  it('starts at the top, keeps the saved offset and never goes negative', () => {
    expect(homeScroll()).toBe(0);
    saveHomeScroll(340);
    expect(homeScroll()).toBe(340);
    saveHomeScroll(-5);
    expect(homeScroll()).toBe(0);
  });
});
