// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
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

  it('empty (ready, no version): paste field and Save script; no approval controls (Q-1-93)', () => {
    view({ versions: [], onMode: vi.fn() });
    expect(screen.getByRole('textbox', { name: 'Paste script' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save script' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('with a version in view mode: Approve (primary), Edit, Paste new and the skill picker slot come before Treatment', () => {
    const onApprove = vi.fn();
    const onMode = vi.fn();
    view({ onApprove, onMode, onTreatment: vi.fn(), skillPicker: <button type="button">Scenes skill</button> });
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names.indexOf('Scenes skill')).toBeLessThan(names.indexOf('Approve'));
    expect(names.indexOf('Approve')).toBeLessThan(names.indexOf('Edit'));
    expect(names.indexOf('Edit')).toBeLessThan(names.indexOf('Paste new'));
    expect(names.indexOf('Paste new')).toBeLessThan(names.indexOf('Treatment'));
    screen.getByRole('button', { name: 'Approve' }).click();
    expect(onApprove).toHaveBeenCalled();
    screen.getByRole('button', { name: 'Edit' }).click();
    expect(onMode).toHaveBeenCalledWith('edit');
    screen.getByRole('button', { name: 'Paste new' }).click();
    expect(onMode).toHaveBeenCalledWith('paste');
  });

  it('locked: no actions row, no editor and no picker; Treatment and review stay', () => {
    view({ approval: 'locked', versions: [v(1, 'a', 5)], onTreatment: vi.fn(), review: <div>REVIEW</div>, skillPicker: <span>PICK</span> });
    for (const n of ['Approve', 'Edit', 'Paste new']) expect(screen.queryByRole('button', { name: n })).toBeNull();
    expect(screen.queryByText('PICK')).toBeNull();
    expect(screen.getByRole('button', { name: 'Treatment' })).toBeTruthy();
    expect(screen.getByText('REVIEW')).toBeTruthy();
  });

  it('edit mode loads the editor lazily with Save as new version and Cancel', async () => {
    const onMode = vi.fn();
    view({ mode: 'edit', draft: 'a', onMode });
    expect(screen.getByRole('button', { name: 'Save as new version' })).toBeTruthy();
    await vi.waitFor(() => expect(screen.getByRole('textbox', { name: 'Edit script' })).toBeTruthy());
    screen.getByRole('button', { name: 'Cancel' }).click();
    expect(onMode).toHaveBeenCalledWith('view');
  });

  it('paste mode with a version: Save script is disabled for an empty draft; review is hidden outside view mode', () => {
    view({ mode: 'paste', draft: '  ', review: <div>REVIEW</div>, onSave: vi.fn() });
    expect((screen.getByRole('button', { name: 'Save script' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText('REVIEW')).toBeNull();
  });

  it('an older version without text shows a loading hint and cannot be edited yet', () => {
    const old: ScriptVersionEntry = { ...v(1, ''), text: undefined };
    vi.useFakeTimers();
    const { container } = view({ versions: [old], versionId: old.id });
    expect(container.textContent).not.toContain('Loading…');
    act(() => { vi.advanceTimersByTime(200); });
    expect(container.textContent).toContain('Loading…');
    vi.useRealTimers();
    expect((screen.getByRole('button', { name: 'Edit' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('after a duplicate the newest version is unapproved: editable, the old approved version does not lock', () => {
    view({ approval: 'none', versions: [v(1, 'old', 10), v(2, 'old')] });
    expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
  });

  it('a pick of an approved, older version is read-only', () => {
    const versions = [v(1, 'a', 10), v(2, 'b', 20)];
    view({ approval: 'locked', versions, versionId: versions[0]!.id });
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('shows the error badge as an alert', () => {
    view({ error: 'boom' });
    expect(screen.getByRole('alert').textContent).toContain('boom');
  });

});
