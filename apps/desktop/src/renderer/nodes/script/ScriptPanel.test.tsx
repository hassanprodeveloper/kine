// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScriptVersionEntry } from '@kine/schema';
import { ScriptPanelView } from './ScriptPanel';

afterEach(cleanup);

const v = (version: number, text: string, approvedAt: number | null = null): ScriptVersionEntry => ({
  id: `0000000000000000000000000${version}`, version, source: 'pasted', sha256: 'x', createdAt: 1, approvedAt, text,
});
const view = (over: Partial<Parameters<typeof ScriptPanelView>[0]> = {}) =>
  render(<ScriptPanelView nodeId="n1" state="ready" approval="none" versions={[v(1, 'INT. ROOM - DAY\nhello')]} versionId={null} error={null} onSelect={() => undefined} onClose={() => undefined} {...over} />);

describe('ScriptPanelView (DL-133)', () => {
  it('has one tab per version and a Close button', () => {
    const onClose = vi.fn();
    view({ versions: [v(1, 'a'), v(2, 'b')], onClose });
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['v1', 'v2']);
    expect(screen.getByRole('tab', { name: 'v2' }).getAttribute('aria-selected')).toBe('true');
    screen.getByRole('button', { name: 'Close' }).click();
    expect(onClose).toHaveBeenCalled();
  });
  it('renders the text as text, never HTML', () => {
    view({ versions: [v(1, '<script>alert(1)</script>')] });
    const box = screen.getByTestId('script-panel-text');
    expect(box.querySelector('script')).toBeNull();
    expect(box.textContent).toContain('<script>alert(1)</script>');
  });
  it('shows the read-only note only when locked', () => {
    view({ approval: 'locked', versions: [v(1, 'a', 5)] });
    expect(screen.getByText(/Read-only after approval/)).toBeTruthy();
    cleanup();
    view();
    expect(screen.queryByText(/Read-only after approval/)).toBeNull();
  });
});
