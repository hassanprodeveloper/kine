// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorScreenView } from './EditorScreen';

afterEach(cleanup);

describe('EditorScreenView (DL-134)', () => {
  it('holds Media, Preview, Properties and Timeline in a region named Video editor', () => {
    render(<EditorScreenView state={{ kind: 'ready', clipCount: 0, fps: 24 }} onRetry={() => undefined} toolbarStart={<span>switch</span>} />);
    const region = screen.getByRole('region', { name: 'Video editor' });
    for (const n of ['Media', 'Preview', 'Properties', 'Timeline']) expect(within(region).getByRole('region', { name: n })).toBeTruthy();
    expect(within(region).getByRole('toolbar', { name: 'Editor' })).toBeTruthy();
    expect(within(region).getByText("The timeline fills with the film's clips")).toBeTruthy();
  });

  it('counts clips when there are some', () => {
    render(<EditorScreenView state={{ kind: 'ready', clipCount: 3, fps: 24 }} onRetry={() => undefined} />);
    expect(screen.getByText('3 clips')).toBeTruthy();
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
