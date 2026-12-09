// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorNodeView } from '../canvas/design/EditorNodeView';
import { editorSummary } from './EditorNode';

afterEach(cleanup);

const key = (clips: number) => JSON.stringify({ rows: [{ clips: Array.from({ length: clips }, () => ({})) }], rest: ['S02', 'S03'] });

describe('Editor node (DL-134)', () => {
  it('sums clips and scenes', () => {
    expect(editorSummary(key(0))).toMatchObject({ clips: 0, scenes: 3, sub: '0 clips · 3 scenes' });
    expect(editorSummary(key(1)).sub).toBe('1 clip · 3 scenes');
  });

  it('Open editor is disabled without clips, enabled with one, and opens', () => {
    const onOpen = vi.fn();
    const { rerender } = render(<EditorNodeView sub="0 clips · 3 scenes" canOpen={false} onOpen={onOpen} />);
    expect((screen.getByRole('button', { name: 'Open editor' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<EditorNodeView sub="1 clip · 3 scenes" canOpen onOpen={onOpen} />);
    const b = screen.getByRole('button', { name: 'Open editor' });
    expect((b as HTMLButtonElement).disabled).toBe(false);
    b.click();
    expect(onOpen).toHaveBeenCalled();
    expect(screen.queryByText('Planned · v1.1')).toBeNull();
  });
});
