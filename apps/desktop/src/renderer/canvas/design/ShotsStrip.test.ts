// W22: wheel input over the Shots strip scrolls it sideways; vertical wheel still pans the canvas.
import { describe, expect, it } from 'vitest';
import { stripAtEnd, stripWheelDelta } from './ShotsNodeView';

const room = { scrollWidth: 1200, clientWidth: 800, scrollLeft: 0 };
describe('stripWheelDelta (W22)', () => {
  it('takes a mostly sideways swipe', () => expect(stripWheelDelta({ deltaX: 30, deltaY: 4, shiftKey: false }, room)).toBe(30));
  it('turns Shift + wheel into a sideways scroll', () => expect(stripWheelDelta({ deltaX: 0, deltaY: 40, shiftKey: true }, room)).toBe(40));
  it('leaves a vertical wheel to the canvas', () => expect(stripWheelDelta({ deltaX: 2, deltaY: 40, shiftKey: false }, room)).toBe(0));
  it('leaves everything to the canvas when the strip fits', () => expect(stripWheelDelta({ deltaX: 30, deltaY: 0, shiftKey: false }, { ...room, scrollWidth: 800 })).toBe(0));
  it('lets the canvas take a swipe past either end', () => {
    expect(stripWheelDelta({ deltaX: -30, deltaY: 0, shiftKey: false }, room)).toBe(0);
    expect(stripWheelDelta({ deltaX: 30, deltaY: 0, shiftKey: false }, { ...room, scrollLeft: 400 })).toBe(0);
  });
});

describe('stripAtEnd (W22)', () => {
  it('is true when the last card is in view or the strip fits', () => {
    expect(stripAtEnd(room)).toBe(false);
    expect(stripAtEnd({ ...room, scrollLeft: 399.5 })).toBe(true);
    expect(stripAtEnd({ ...room, scrollWidth: 800 })).toBe(true);
  });
});
