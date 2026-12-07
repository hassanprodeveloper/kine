// @vitest-environment jsdom
// U13-T02 (moved from ScriptNode.keyboard.test.tsx, U5-T04): the panel's version tabs; arrows move, Enter or Space selects.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScriptVersionEntry } from '@kine/schema';
import { ScriptPanelView } from './ScriptPanel';

afterEach(cleanup);

const v = (version: number): ScriptVersionEntry => ({ id: `0000000000000000000000000${version}`, version, source: 'pasted', sha256: 'x', createdAt: 1, approvedAt: null, text: 't' });

describe('Script panel version tabs keyboard', () => {
  it('arrow keys move focus between tabs; Enter and Space select', () => {
    const onSelect = vi.fn();
    render(<ScriptPanelView nodeId="n1" state="ready" approval="none" versions={[v(1), v(2)]} versionId={v(1).id} error={null} onSelect={onSelect} onClose={vi.fn()} />);
    const first = screen.getByRole('tab', { name: 'v1' });
    const second = screen.getByRole('tab', { name: 'v2' });
    expect(first.getAttribute('aria-selected')).toBe('true');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'Enter' });
    fireEvent.keyUp(second, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(v(2).id);
    onSelect.mockClear();
    fireEvent.keyDown(first, { key: 'ArrowLeft' });
    fireEvent.keyDown(first, { key: ' ' });
    fireEvent.keyUp(first, { key: ' ' });
    expect(onSelect).toHaveBeenCalledWith(v(1).id);
  });
});
