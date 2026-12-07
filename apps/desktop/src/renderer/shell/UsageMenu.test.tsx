// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UsageMenu } from './UsageMenu';

const NOW = 1_700_000_000_000 + 3 * 60_000;
const usage = {
  backend: 'claude-cli',
  observedAt: 1_700_000_000_000,
  windows: [
    { id: 'session' as const, usedPercent: 41.6, resetsAt: NOW + (2 * 60 + 14) * 60_000, status: 'allowed' as const },
    { id: 'weekly' as const, usedPercent: 100, resetsAt: NOW + (3 * 24 + 4) * 3_600_000, status: 'rejected' as const },
  ],
};
afterEach(cleanup);
const show = (u: typeof usage | null, refreshing = false): HTMLElement => render(<UsageMenu usage={u} now={NOW} refreshing={refreshing} onRefresh={() => undefined} />).container;

describe('UsageMenu (DL-81)', () => {
  it('draws the head, age, both rows and bars', () => {
    const c = show(usage);
    expect(c.textContent).toContain('Claude Code usage');
    expect(c.textContent).toContain('Updated 3 min ago');
    expect(c.textContent).toContain('5-hour session');
    expect(c.textContent).toContain('resets in 2h 14m');
    expect(c.textContent).toContain('Weekly');
    expect(c.textContent).toContain('resets in 3d 4h');
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
    const fills = screen.getAllByRole('progressbar').map((b) => b.querySelector('[data-testid="usage-fill"]') as HTMLElement);
    expect(fills[0]?.style.getPropertyValue('--percent')).toBe('42%');
    expect(fills[1]?.style.getPropertyValue('--percent')).toBe('100%');
    expect(fills[1]?.getAttribute('style')).toContain('var(--danger)');
  });
  it('replaces the Refresh label with a spinner while refreshing', () => {
    vi.useFakeTimers();
    show(usage, true);
    expect(screen.getByRole('button').hasAttribute('data-pending')).toBe(false);
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole('button').hasAttribute('data-pending')).toBe(true);
    vi.useRealTimers();
  });
  it('says so with no reading and still offers Refresh', () => {
    const c = show(null);
    expect(c.textContent).toContain("No usage yet. It appears after Claude Code's next run.");
    expect(screen.getByRole('button', { name: 'Refresh' })).toBeTruthy();
  });
});
