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
