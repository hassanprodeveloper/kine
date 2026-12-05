// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
vi.hoisted(() => void Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true }));
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NodeProps } from '@xyflow/react';
import { createElement } from 'react';
import { kineStore } from '../store';
import { buildNodeTypes, FallbackNode, nodeTypeForFile, nodeTypes, toneForState } from './nodeTypes';
import { leaveProject } from './ProjectScreen';
import { CANVAS_DELETE_KEY_CODE, createGrowthTracker, createPositionCommitter, isMenuKey, PaneMenu, PaneMenuView, POSITION_DEBOUNCE_MS, pressHistory, RootCanvas, sendHistory, TOOLBAR_ITEMS, toolbarItems, toFlowNodes } from './RootCanvas';

// shortcutCaps reads navigator.platform; jsdom reports none, the specs expect macOS caps.
afterEach(cleanup);

const row = (id: string, x: number, y: number, canvas = 'root', type = 'script') => ({ id, type, canvas, x, y });

function fakeTimers() {
  let now = 0;
  const q: { at: number; cb: () => void; live: boolean }[] = [];
  return {
    setTimeout: (cb: () => void, ms: number) => {
      const t = { at: now + ms, cb, live: true };
      q.push(t);
      return t;
    },
    clearTimeout: (h: unknown) => void ((h as { live: boolean }).live = false),
    advance(ms: number) {
      now += ms;
      for (const t of q) if (t.live && t.at <= now) {
          t.live = false;
          t.cb();
        }
    },
  };
}

describe('nodeTypes (Q-1-36, Q-1-46)', () => {
  it('maps file names to node types', () => {
    expect(nodeTypeForFile('../nodes/ScriptNode.tsx')).toBe('script');
    expect(nodeTypeForFile('../nodes/ScenesNode.tsx')).toBe('scenes');
    expect(nodeTypeForFile('../nodes/ShotsNode.tsx')).toBe('shots');
    expect(nodeTypeForFile('../nodes/helper.tsx')).toBeUndefined();
  });

  it('has no `shot` type: shot cards live in the Shots node strip (W22)', () => {
    expect(nodeTypes).not.toHaveProperty('shot');
    expect(nodeTypes).toHaveProperty('shots');
  });

  it('builds from files and rejects duplicates', () => {
    const C = () => null;
    expect(Object.keys(buildNodeTypes({ '../nodes/ScriptNode.tsx': { default: C }, '../nodes/x.tsx': { default: C } }))).toEqual(['script']);
    expect(() => buildNodeTypes({ '../nodes/ScriptNode.tsx': { default: C }, '../other/ScriptNode.tsx': { default: C } })).toThrow(/duplicate/);
  });

  it('resolves a type without a component to the fallback node, which renders its store row', () => {
    const resolved = nodeTypes['not-built-yet'] ?? nodeTypes['default'];
    expect(resolved).toBe(FallbackNode);
    // Server rendering reads the store's initial state, so seed that (restored below).
    const initialNodes = kineStore.getInitialState().entities['nodes']!;
    initialNodes['n1'] = { id: 'n1', type: 'script', canvas: 'root', state: 'ready', x: 0, y: 0 };
    const html = renderToStaticMarkup(createElement(resolved!, { data: { id: 'n1' } } as unknown as NodeProps));
    delete initialNodes['n1'];
    expect(html).toContain('script');
    expect(html).toContain('ready');
  });

  it('maps node states to badge tones (Q-1-93)', () => {
    expect(toneForState('ready')).toBe('success');
    expect(toneForState('working')).toBe('accent');
    expect(toneForState('failed')).toBe('danger');
    expect(toneForState('paused')).toBe('warning');
    expect(toneForState('interrupted')).toBe('warning');
    expect(toneForState('preparing')).toBe('neutral');
    expect(toneForState(undefined)).toBe('neutral');
  });
});

describe('toFlowNodes', () => {
  it('turns root nodes from the store into flow nodes with data = { id } only', () => {
    const nodes = toFlowNodes({ a: row('a', 1, 2), b: row('b', 3, 4, 'scene:s1', 'shot') });
    expect(nodes).toEqual([{ id: 'a', type: 'script', position: { x: 1, y: 2 }, data: { id: 'a' } }]);
  });

  it('keeps the live position of a node being dragged', () => {
    const prev = [{ id: 'a', position: { x: 50, y: 60 }, data: { id: 'a' }, dragging: true }];
    expect(toFlowNodes({ a: row('a', 1, 2) }, prev)[0]!.position).toEqual({ x: 50, y: 60 });
  });
});

describe('createPositionCommitter (13 §8: 300 ms)', () => {
  it('sends one node.update with the last position after the window', () => {
    const t = fakeTimers();
    const send = vi.fn();
    const c = createPositionCommitter(send, t);
    c.schedule('a', 1, 1);
    t.advance(100);
    c.schedule('a', 2, 2);
    t.advance(POSITION_DEBOUNCE_MS - 1);
    expect(send).not.toHaveBeenCalled();
    t.advance(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith({ id: 'a', x: 2, y: 2 });
    t.advance(1000);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('debounces each node separately and flush sends what is waiting', () => {
    const t = fakeTimers();
    const send = vi.fn();
    const c = createPositionCommitter(send, t);
    c.schedule('a', 1, 1);
    c.schedule('b', 2, 2);
    c.flush();
    expect(send.mock.calls.map((x) => (x[0] as { id: string }).id).sort()).toEqual(['a', 'b']);
    t.advance(1000);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('a failed node.update is surfaced', () => {
  it('reports the error with the move so the node can be reverted', async () => {
    const t = fakeTimers();
    const onError = vi.fn();
    const c = createPositionCommitter(() => Promise.reject(new Error('locked')), t, POSITION_DEBOUNCE_MS, onError);
    c.schedule('a', 7, 8);
    t.advance(POSITION_DEBOUNCE_MS);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'locked' }), { id: 'a', x: 7, y: 8 }));
  });

  it('re-deriving from the store puts the node back at its stored position', () => {
    const stored = { a: row('a', 1, 2) };
    const moved = [{ id: 'a', position: { x: 99, y: 99 }, data: { id: 'a' } }];
    expect(toFlowNodes(stored, moved)[0]!.position).toEqual({ x: 1, y: 2 });
  });
});

describe('leaveProject', () => {
  it('closes the project then goes home', async () => {
    const command = vi.fn().mockResolvedValue({});
    const home = vi.fn();
    expect(await leaveProject({ command } as never, 'p1', home)).toBeNull();
    expect(command).toHaveBeenCalledWith('project.close', { id: 'p1' });
    expect(home).toHaveBeenCalledTimes(1);
  });

  it('stays on the screen and returns the error when project.close fails', async () => {
    const home = vi.fn();
    const err = await leaveProject({ command: vi.fn().mockRejectedValue(new Error('busy')) } as never, 'p1', home);
    expect(err?.message).toBe('busy');
    expect(home).not.toHaveBeenCalled();
  });
});

describe('canvas toolbar (S2-T19)', () => {
  it('lists the reference tools in order and draws the DL-79 glyphs', () => {
    expect(TOOLBAR_ITEMS.map((t) => (t === 'sep' ? 'sep' : t.label))).toEqual(['Fit to screen', 'Tidy up', 'Undo', 'Redo']);
    const tool = (label: string) => TOOLBAR_ITEMS.find((t) => t !== 'sep' && t.label === label);
    expect(tool('Fit to screen')).toMatchObject({ icon: 'fit' });
    expect(tool('Tidy up')).toMatchObject({ icon: 'tidy' });
    expect(tool('Tidy up')).toMatchObject({ keys: ['⇧', 'T'] });
  });

  it('has no Select or Hand (DL-72); Undo and Redo follow Tidy up (DL-90 amended); no Add node (DL-77)', () => {
    const ids = TOOLBAR_ITEMS.filter((t) => t !== 'sep').map((t) => (t as { id: string }).id);
    expect(ids).toEqual(['fit', 'tidy', 'undo', 'redo']);
  });
});

describe('RootCanvas', () => {
  it('shows the EmptyState when the store holds no root nodes', () => {
    kineStore.setState((s) => ({ entities: { ...s.entities, nodes: {} } }));
    expect(renderToStaticMarkup(<RootCanvas projectId="p" />)).toContain('Nothing on the canvas yet');
  });
});

describe('drag stop (DL-74)', () => {
  it('cancel drops the waiting node.update', () => {
    const send = vi.fn();
    const timers = { setTimeout: vi.fn(() => 1), clearTimeout: vi.fn() };
    const c = createPositionCommitter(send, timers);
    c.schedule('a', 1, 2);
    c.cancel('a');
    c.flush();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('canvas context menu (PL-42)', () => {
  it('offers Tidy up, which runs the same action as the toolbar and closes the menu', () => {
    const onTidy = vi.fn();
    const onClose = vi.fn();
    render(<PaneMenuView x={5} y={6} onTidy={onTidy} onClose={onClose} />);
    expect(screen.getByRole('menu', { name: 'Canvas menu' })).toBeTruthy();
    const item = screen.getByRole('menuitem', { name: /Tidy up/ });
    expect(item.textContent).toContain('⇧T');
    fireEvent.click(item);
    expect(onTidy).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('focuses the first item on open', async () => {
    render(<PaneMenu x={5} y={6} onTidy={vi.fn()} onClose={vi.fn()} />);
    const menu = screen.getByRole('menu', { name: 'Canvas menu' });
    await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  });
});

describe('PaneMenu dismissal (V13-T12)', () => {
  it('closes on Escape, through the kit Popover', () => {
    const onClose = vi.fn();
    render(<PaneMenu x={1} y={2} onTidy={vi.fn()} onClose={onClose} />);
    expect(screen.getByTestId('pane-menu')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('menu', { name: 'Canvas menu' }), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('canvas menu keys (C2)', () => {
  it('Shift+F10 and the ContextMenu key open it; plain F10 and Ctrl chords do not', () => {
    const k = (o: object) => ({ key: '', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, ...o });
    expect(isMenuKey(k({ key: 'F10', shiftKey: true }))).toBe(true);
    expect(isMenuKey(k({ key: 'ContextMenu' }))).toBe(true);
    expect(isMenuKey(k({ key: 'F10' }))).toBe(false);
    expect(isMenuKey(k({ key: 'F10', shiftKey: true, ctrlKey: true }))).toBe(false);
  });
});

describe('growth overlap (DL-74 (3), PL-45)', () => {
  const nd = (id: string, y: number, h: number) => ({ id, position: { x: 0, y }, data: {}, measured: { width: 100, height: h } });
  it('names the lower node once when a grown node overlaps it, none otherwise', () => {
    const t = createGrowthTracker();
    expect(t.observe([nd('a', 0, 50), nd('b', 60, 50)])).toEqual([]);
    expect(t.observe([nd('a', 0, 55), nd('b', 60, 50)])).toEqual([]);
    expect(t.observe([nd('a', 0, 90), nd('b', 60, 50)])).toEqual(['b']);
    expect(t.observe([nd('a', 0, 90), nd('b', 60, 50)])).toEqual([]);
  });
});

describe('delete keys (PL-38)', () => {
  it('Backspace and Delete are not bound to node removal', () => {
    expect(CANVAS_DELETE_KEY_CODE).toBeNull();
  });
});

describe('undo / redo keys', () => {
  it('send the history commands on the project stream', async () => {
    const send = vi.fn().mockResolvedValue({});
    await sendHistory(send, 'p1', 'undo');
    await sendHistory(send, 'p1', 'redo');
    expect(send).toHaveBeenNthCalledWith(1, 'undo', { projectId: 'p1' }, 'project:p1');
    expect(send).toHaveBeenNthCalledWith(2, 'redo', { projectId: 'p1' }, 'project:p1');
  });

  it('toolbar Undo and Redo are disabled when the flags are false and send once when enabled', async () => {
    const dis = (f: { canUndo: boolean; canRedo: boolean }) => toolbarItems(f).filter((t) => t !== 'sep').map((t) => [(t as { id: string }).id, (t as { disabled?: boolean }).disabled === true]).filter(([id]) => id === 'undo' || id === 'redo');
    expect(dis({ canUndo: false, canRedo: false })).toEqual([['undo', true], ['redo', true]]);
    expect(dis({ canUndo: true, canRedo: false })).toEqual([['undo', false], ['redo', true]]);
    const send = vi.fn().mockResolvedValue({ applied: 'node.update', canUndo: false, canRedo: true });
    const onFlags = vi.fn();
    await pressHistory(send, 'p1', 'undo', onFlags);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith('undo', { projectId: 'p1' }, 'project:p1');
    expect(onFlags).toHaveBeenCalledWith({ canUndo: false, canRedo: true });
  });
});
