// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { emptyEditorProject, type EditorProject } from '@kine/schema';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorScreenView } from './EditorScreen';
import { EditorStoreProvider } from './store/context';
import { createEditorStore } from './store/editor-store';

afterEach(cleanup);

function withClips(n: number): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = Array.from({ length: n }, (_, i) => ({ type: 'video' as const, id: `c${i}`, name: `c${i}`, startTime: i * 10000, duration: 10000, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto' as const, assetId: `a${i}`, source: null }));
  return p;
}

function provide(n: number, children: ReactNode) {
  const client = { query: vi.fn(async () => ({ project: withClips(n), rev: 1, fps: 24 as const })), command: vi.fn() } as never;
  const store = createEditorStore(client, 'p1');
  store.setState({ status: 'ready', project: withClips(n), rev: 1 });
  return <EditorStoreProvider store={store}>{children}</EditorStoreProvider>;
}

function exportButton(project: EditorProject) {
  const client = { query: vi.fn(async () => ({ project, rev: 1, fps: 24 as const })), command: vi.fn() } as never;
  const store = createEditorStore(client, 'p1');
  store.setState({ status: 'ready', project, rev: 1 });
  render(<EditorStoreProvider store={store}><EditorScreenView state={{ kind: 'ready' }} onRetry={() => undefined} projectId="p1" /></EditorStoreProvider>);
  return screen.getByRole('button', { name: 'Export' });
}

describe('toolbar Export follows the drawable rule (A-E4-1, E4-F01)', () => {
  it('is disabled when every clip is hidden', () => {
    const p = withClips(2);
    for (const e of p.tracks.main.elements) e.hidden = true;
    expect(exportButton(p).getAttribute('aria-disabled')).toBe('true');
  });
  it('is disabled when the only populated track is hidden', () => {
    const p = withClips(2);
    p.tracks.main.hidden = true;
    expect(exportButton(p).getAttribute('aria-disabled')).toBe('true');
  });
  it('is disabled for a placeholder-only timeline', () => {
    const p = withClips(1);
    p.tracks.main.elements = [{ type: 'placeholder', id: 'ph', name: 'ph', startTime: 0, duration: 10000, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto' } as never];
    expect(exportButton(p).getAttribute('aria-disabled')).toBe('true');
  });
  it('is enabled with one visible clip', () => {
    expect(exportButton(withClips(1)).getAttribute('aria-disabled')).toBeNull();
  });
});

describe('EditorScreenView (DL-134)', () => {
  it('holds Media, Preview, Properties and Timeline in a region named Video editor', () => {
    render(provide(0, <EditorScreenView state={{ kind: 'ready' }} onRetry={() => undefined} toolbarStart={<span>switch</span>} />));
    const region = screen.getByRole('region', { name: 'Video editor' });
    for (const n of ['Media', 'Preview', 'Properties', 'Timeline']) expect(within(region).getByRole('region', { name: n })).toBeTruthy();
    expect(within(region).getByRole('toolbar', { name: 'Editor' })).toBeTruthy();
    expect(within(region).getByText("The timeline fills with the film's clips")).toBeTruthy();
    expect(within(region).getByText('Nothing to play yet')).toBeTruthy();
    expect(within(region).getByText('No media yet')).toBeTruthy();
    expect(within(region).getByText('Select a clip to see its properties')).toBeTruthy();
  });

  it('counts clips when there are some', () => {
    render(provide(3, <EditorScreenView state={{ kind: 'ready' }} onRetry={() => undefined} />));
    expect(screen.getByText('3 clips')).toBeTruthy();
    expect(screen.queryByText('Nothing to play yet')).toBeNull();
  });

  it('loading shows no empty line; error shows an alert and Retry', () => {
    const onRetry = vi.fn();
    const { rerender } = render(<EditorScreenView state={{ kind: 'loading' }} onRetry={onRetry} />);
    expect(screen.queryByText("The timeline fills with the film's clips")).toBeNull();
    rerender(<EditorScreenView state={{ kind: 'error', message: 'boom' }} onRetry={onRetry} />);
    expect(within(screen.getByRole('alert')).getByText('boom')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
  });
});
