import { describe, expect, it, vi } from 'vitest';
import { neighborNode, openFocusedNode } from './node-focus';

const nodes = [
  { id: 'script', x: 0, y: 0 },
  { id: 'scenes', x: 400, y: 0 },
  { id: 'shotsA', x: 800, y: 0 },
  { id: 'shotsB', x: 800, y: 300 },
  { id: 'lone', x: 0, y: 900 },
];
const edges = [
  { source: 'script', target: 'scenes' },
  { source: 'scenes', target: 'shotsA' },
  { source: 'scenes', target: 'shotsB' },
];

describe('neighborNode (C10)', () => {
  it('Right follows an edge out, Left follows one in', () => {
    expect(neighborNode(edges, nodes, 'script', 'ArrowRight')).toBe('scenes');
    expect(neighborNode(edges, nodes, 'shotsB', 'ArrowLeft')).toBe('scenes');
    expect(neighborNode(edges, nodes, 'script', 'ArrowLeft')).toBeNull();
  });
  it('Down and Up step between siblings', () => {
    expect(neighborNode(edges, nodes, 'shotsA', 'ArrowDown')).toBe('shotsB');
    expect(neighborNode(edges, nodes, 'shotsB', 'ArrowUp')).toBe('shotsA');
    expect(neighborNode(edges, nodes, 'shotsB', 'ArrowDown')).toBeNull();
  });
  it('an unconnected node goes nowhere', () => {
    expect(neighborNode(edges, nodes, 'lone', 'ArrowRight')).toBeNull();
  });
});

// No DOM in this project's unit tests: a stub element carries only what openFocusedNode touches.
function fake(parts: { buttons?: { textContent: string; click(): void }[]; inner?: { focus(): void; dispatchEvent(e: unknown): void } | null }): HTMLElement {
  return {
    querySelectorAll: () => parts.buttons ?? [],
    querySelector: () => parts.inner ?? null,
  } as unknown as HTMLElement;
}

describe('openFocusedNode (C10)', () => {
  it('presses a Script Open button', () => {
    let hit = 0;
    expect(openFocusedNode(fake({ buttons: [{ textContent: ' Open ', click: () => hit++ }] }))).toBe(true);
    expect(hit).toBe(1);
  });
  it('passes Enter to the first focusable part', () => {
    class Ev { constructor(public type: string, public init: { key: string }) {} }
    vi.stubGlobal('KeyboardEvent', Ev);
    const sent: unknown[] = [];
    let focused = false;
    expect(openFocusedNode(fake({ inner: { focus: () => (focused = true), dispatchEvent: (e) => sent.push(e) } }))).toBe(true);
    vi.unstubAllGlobals();
    expect(focused).toBe(true);
    expect(sent).toEqual([{ type: 'keydown', init: { key: 'Enter', bubbles: true, cancelable: true } }]);
  });
  it('does nothing for a node with nothing to open', () => {
    expect(openFocusedNode(fake({}))).toBe(false);
  });
});
