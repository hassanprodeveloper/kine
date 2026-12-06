// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IssuesChip } from './shot-issues';

afterEach(cleanup);

describe('IssuesChip on the kit Button (U8-T02)', () => {
  const summary = { count: 2, tone: 'warning' as const, label: '2 issues, show details' };

  it('is a quiet small kit button named by its aria-label, with no title', () => {
    render(<IssuesChip summary={summary} onOpen={() => undefined} />);
    const b = screen.getByRole('button', { name: '2 issues, show details' });
    expect(b.getAttribute('data-variant')).toBe('quiet');
    expect(b.getAttribute('data-size')).toBe('sm');
    expect(b.getAttribute('data-testid')).toBe('issues-chip');
    expect(b.hasAttribute('title')).toBe(false);
  });

  it('a press opens once and does not reach the card; a double click stays on the chip', () => {
    const onOpen = vi.fn();
    const onCard = vi.fn();
    render(
      <div onClick={onCard} onDoubleClick={onCard} onPointerDown={onCard} onMouseDown={onCard}>
        <IssuesChip summary={summary} onOpen={onOpen} />
      </div>,
    );
    const b = screen.getByTestId('issues-chip');
    fireEvent.pointerDown(b, { pointerId: 1, pointerType: 'mouse', button: 0 });
    fireEvent.pointerUp(b, { pointerId: 1, pointerType: 'mouse', button: 0 });
    fireEvent.click(b, { detail: 1 });
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.doubleClick(b);
    expect(onCard).not.toHaveBeenCalled();
  });

  it('Enter and Space press it', () => {
    const onOpen = vi.fn();
    render(<IssuesChip summary={summary} onOpen={onOpen} />);
    const b = screen.getByTestId('issues-chip');
    b.focus();
    fireEvent.keyDown(b, { key: 'Enter' });
    fireEvent.keyUp(b, { key: 'Enter' });
    fireEvent.keyDown(b, { key: ' ' });
    fireEvent.keyUp(b, { key: ' ' });
    expect(onOpen).toHaveBeenCalledTimes(2);
  });
});
