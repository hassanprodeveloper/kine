// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { emptyEditorProject, type EditorSyncChange, type EditorSyncOffer } from '@kine/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorStoreProvider } from '../store/context';
import { createEditorStore } from '../store/editor-store';
import Offers from './Offers';
import RebuildDialog from './RebuildDialog';

afterEach(cleanup);

const offer = (id: string, kind: EditorSyncOffer['kind'], name = id, newName: string | null = null): EditorSyncOffer => ({ id, kind, elementId: `e-${id}`, name, newName });

type SyncResult = { rev: number; changed: boolean; changes: EditorSyncChange[]; offers: EditorSyncOffer[] };
function setup(offers: EditorSyncOffer[], command: ReturnType<typeof vi.fn> = vi.fn(async (): Promise<SyncResult> => ({ rev: 1, changed: false, changes: [], offers: [] }))) {
  const query = vi.fn(async () => ({ project: emptyEditorProject(), rev: 1, fps: 24 as const }));
  const store = createEditorStore({ query, command } as never, 'p1');
  store.setState({ status: 'ready', rev: 1, offers });
  const ui = render(
    <EditorStoreProvider store={store}>
      <Offers />
      <RebuildDialog />
    </EditorStoreProvider>,
  );
  return { store, command, ui };
}

describe('Offers (E2-T04)', () => {
  it('renders nothing without offers', () => {
    setup([]);
    expect(screen.queryByRole('status', { name: 'Sync offers' })).toBeNull();
  });
  it('shows the copy of each kind', () => {
    setup([offer('a', 'swap', 'Clip A', 'Clip A2'), offer('b', 'move', 'Clip B'), offer('c', 'remove', 'Clip C')]);
    const region = screen.getByRole('status', { name: 'Sync offers' });
    expect(within(region).getByText('Clip A was edited. The canvas now selects Clip A2.')).toBeTruthy();
    expect(within(region).getByText('Clip B was edited. Its shot moved on the canvas.')).toBeTruthy();
    expect(within(region).getByText('Clip C was edited. Its shot or take was removed on the canvas.')).toBeTruthy();
  });
  it('collapses past three offers behind "Show all (n)"', () => {
    setup([1, 2, 3, 4, 5].map((n) => offer(`o${n}`, 'move', `C${n}`)));
    const region = screen.getByRole('status', { name: 'Sync offers' });
    expect(within(region).getAllByRole('button', { name: 'Apply' })).toHaveLength(3);
    fireEvent.click(within(region).getByRole('button', { name: 'Show all (5)' }));
    expect(within(region).getAllByRole('button', { name: 'Apply' })).toHaveLength(5);
    expect(within(region).queryByRole('button', { name: /Show all/ })).toBeNull();
  });
  it('Apply sends editor.sync with accept:[id]', async () => {
    const f = setup([offer('a', 'move')]);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(f.command).toHaveBeenCalledWith('editor.sync', { accept: ['a'] }, 'project:p1'));
    await waitFor(() => expect(screen.queryByRole('status', { name: 'Sync offers' })).toBeNull());
  });
  it('Dismiss hides the row', () => {
    setup([offer('a', 'move', 'A'), offer('b', 'move', 'B')]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]!);
    const region = screen.getByRole('status', { name: 'Sync offers' });
    expect(within(region).getAllByRole('button', { name: 'Apply' })).toHaveLength(1);
    expect(within(region).queryByText(/^A was edited/)).toBeNull();
  });
});

describe('RebuildDialog (E2-T04)', () => {
  it('lists the dry-run changes by group, then Cancel closes without a rebuild', async () => {
    const command = vi.fn(async () => ({ rev: 1, changed: false, changes: [{ kind: 'replace' as const, elementId: 'x', name: 'Clip 2' }, { kind: 'remove' as const, elementId: 'y', name: 'Clip 3' }], offers: [] as EditorSyncOffer[] }));
    setup([], command);
    fireEvent.click(screen.getByRole('button', { name: 'Rebuild from canvas' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Rebuild from canvas?' });
    const removed = within(dialog).getByText('Removed').parentElement!;
    expect(within(removed).getByText('Clip 3')).toBeTruthy();
    expect(within(within(dialog).getByText('Replaced').parentElement!).getByText('Clip 2')).toBeTruthy();
    expect(within(dialog).queryByText('Moved')).toBeNull();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(command).toHaveBeenCalledTimes(1);
    expect(command).toHaveBeenCalledWith('editor.sync', { rebuild: true, dryRun: true }, 'project:p1');
  });
  it('shows the zero-change state with only Close', async () => {
    setup([]);
    fireEvent.click(screen.getByRole('button', { name: 'Rebuild from canvas' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('The timeline already matches the canvas.')).toBeTruthy();
    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeTruthy();
    expect(within(dialog).queryByRole('button', { name: 'Rebuild' })).toBeNull();
  });
  it('Rebuild sends the real rebuild and closes; an error stays in an alert', async () => {
    let fail = true;
    const command = vi.fn(async (_t: string, p: { dryRun?: boolean }) => {
      if (p.dryRun !== true && fail) throw new Error('boom');
      return { rev: 1, changed: false, changes: [{ kind: 'insert' as const, elementId: 'z', name: 'Clip 4' }], offers: [] as EditorSyncOffer[] };
    });
    setup([], command as never);
    fireEvent.click(screen.getByRole('button', { name: 'Rebuild from canvas' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('Added')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rebuild' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('boom');
    fail = false;
    fireEvent.click(within(dialog).getByRole('button', { name: 'Rebuild' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});
