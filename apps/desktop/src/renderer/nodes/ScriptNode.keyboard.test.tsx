// @vitest-environment jsdom
// U5-T04: the Versions switch is a kit ToggleButtonGroup; arrow keys move between versions, Space or Enter selects.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ScriptVersionEntry } from '@kine/schema';
import { ScriptNodeView } from './ScriptNode';

afterEach(cleanup);

const v = (version: number): ScriptVersionEntry => ({ id: `0000000000000000000000000${version}`, version, source: 'pasted', sha256: 'x', createdAt: 1, approvedAt: null, text: 't' });

describe('Script Versions switch keyboard', () => {
  it('arrow keys move focus between versions and Enter selects', () => {
    const onSelect = vi.fn();
    render(
      <ScriptNodeView state="ready" approval="none" versions={[v(1), v(2)]} selectedId={v(1).id} mode="view" draft="" busy={false} error={null} onSelect={onSelect} onMode={vi.fn()} onDraft={vi.fn()} onSave={vi.fn()} onApprove={vi.fn()} />,
    );
    const first = screen.getByRole('radio', { name: 'v1' });
    const second = screen.getByRole('radio', { name: 'v2' });
    expect(first.getAttribute('aria-checked')).toBe('true');
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: 'Enter' });
    fireEvent.keyUp(second, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith(v(2).id);
  });
});
