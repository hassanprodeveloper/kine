// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { emptyEditorProject } from '@kine/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractAudioCommand } from '../audio/extract';
import { EditorStoreProvider } from '../store/context';
import { createEditorStore } from '../store/editor-store';
import { EditorContextMenu, type ContextMenuTarget } from './EditorContextMenu';
import { runEditorAction } from './useEditorKeys';

afterEach(cleanup);

const F = 5000;
function setup(target: ContextMenuTarget, selectedIds: string[] = []) {
  const store = createEditorStore({ query: vi.fn(), command: vi.fn() } as never, 'p1');
  const p = emptyEditorProject();
  const clip = (i: number) => ({ type: 'video' as const, id: `c${i}`, name: `S001_SH0${i}_T01`, startTime: i * 48 * F, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto' as const, assetId: `a${i}`, source: null });
  p.tracks.main.elements = [clip(0), clip(1)];
  p.markers = [{ id: 'marker-1', time: 10 * F, label: 'Marker 1', sceneId: null }];
  store.setState({ status: 'ready', project: p, rev: 1, selectedIds, selectedId: selectedIds[0] ?? null });
  const onClose = vi.fn();
  render(<EditorStoreProvider store={store}><EditorContextMenu menu={{ x: 10, y: 10, target, restore: null }} onClose={onClose} /></EditorStoreProvider>);
  return { store, onClose };
}

describe('editor context menus (A-E3-15)', () => {
  it('Clip menu lists its items in order; edit items are disabled with nothing selected', () => {
    setup({ kind: 'clip' });
    const menu = screen.getByRole('menu', { name: 'Clip menu' });
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((i) => i.textContent?.replace(/[A-Z⇧⌘⌫⌥]+$|Del$|Ctrl.*$/, '').trim())).toEqual(['Split at playhead', 'Split and remove left', 'Split and remove right', 'Delete', 'Select all', 'Toggle marker at playhead']);
    expect(items[0]!.getAttribute('aria-disabled')).toBe('true');
    expect(items[4]!.getAttribute('aria-disabled')).not.toBe('true');
  });

  it('Clip menu: the audio item follows sourceAudio and is disabled for several clips (A-E5-4)', () => {
    const { store } = setup({ kind: 'clip' }, ['c0']);
    const item = screen.getByRole('menuitem', { name: 'Extract audio' });
    expect(item.getAttribute('aria-disabled')).not.toBe('true');
    fireEvent.click(item);
    expect(store.getState().project.tracks.audio[0]!.elements).toHaveLength(1);
    cleanup();
    const second = setup({ kind: 'clip' }, ['c0']);
    second.store.getState().execute(extractAudioCommand('c0'));
    cleanup();
    const again = setup({ kind: 'clip' }, ['c0', 'c1']);
    expect(screen.getByRole('menuitem', { name: 'Extract audio' }).getAttribute('aria-disabled')).toBe('true');
    expect(again.onClose).not.toHaveBeenCalled();
  });

  it('Select all runs the store action and closes', () => {
    const { store, onClose } = setup({ kind: 'clip' });
    fireEvent.click(screen.getByRole('menuitem', { name: /Select all/ }));
    expect(store.getState().selectedIds).toEqual(['c0', 'c1']);
    expect(onClose).toHaveBeenCalled();
  });

  it('Track menu adds an overlay track and offers no Remove on main', () => {
    const { store } = setup({ kind: 'track', trackId: emptyEditorProject().tracks.main.id });
    const menu = screen.getByRole('menu', { name: 'Track menu' });
    expect(within(menu).queryByRole('menuitem', { name: 'Remove track' })).toBeNull();
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Add overlay track' }));
    expect(store.getState().project.tracks.overlay).toHaveLength(1);
  });

  it('Marker menu removes the marker', () => {
    const { store } = setup({ kind: 'marker', markerId: 'marker-1' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove marker' }));
    expect(store.getState().project.markers).toHaveLength(0);
  });

  it('Timeline menu shows Snapping and Ripple as checkable items', () => {
    const { store } = setup({ kind: 'lane' });
    const snap = screen.getByRole('menuitemcheckbox', { name: /Snapping/ });
    expect(snap.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('menuitemcheckbox', { name: /Ripple/ }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(snap);
    expect(store.getState().snapping).toBe(false);
  });
});

describe('runEditorAction', () => {
  it('toggles snapping and selects all', () => {
    const { store } = setup({ kind: 'lane' });
    expect(runEditorAction(store, 'toggle-snapping')).toBe(true);
    expect(store.getState().snapping).toBe(false);
    runEditorAction(store, 'select-all');
    expect(store.getState().selectedIds).toHaveLength(2);
  });
});
