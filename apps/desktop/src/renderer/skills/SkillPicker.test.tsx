// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { SkillRowData } from './SkillList';
import { SkillPickerView } from './SkillPicker';

afterEach(cleanup);

const row = (name: string, addedAt: string, enabled = true): SkillRowData => ({ name, description: 'd', instructions: '', builtIn: false, enabled, addedAt });
const ROWS = [row('old', '2026-01-01'), row('off', '2026-02-01', false), row('new', '2026-03-01')];
const noop = (): void => undefined;
const show = (p: Partial<React.ComponentProps<typeof SkillPickerView>>): HTMLElement =>
  render(<SkillPickerView label="Scenes skill" rows={ROWS} names={['new', 'off']} initialOpen onToggle={noop} onManage={noop} {...p} />).container;

describe('SK1 skill picker', () => {
  it('trigger shows the label and the enabled selected count; disabled skills are not listed; newest first', () => {
    show({});
    expect(screen.getByRole('button', { name: /Scenes skill/, hidden: true }).textContent).toBe('Scenes skill · 1');
    const names = screen.getAllByRole('menuitemcheckbox').map((e) => e.textContent);
    expect(names).toEqual(['new', 'old']);
  });
  it('a picked item is aria-checked', () => {
    show({});
    expect(screen.getByRole('menuitemcheckbox', { name: 'new' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('menuitemcheckbox', { name: 'old' }).getAttribute('aria-checked')).toBe('false');
  });
  it('empty list: a disabled "No skills yet" and "Manage skills"', () => {
    show({ rows: [], names: [] });
    expect(screen.getByRole('menuitemcheckbox', { name: 'No skills yet' }).getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByRole('menuitem', { name: 'Manage skills' })).toBeTruthy();
  });
  it('compact shows "N skills" only, and nothing for 0', () => {
    show({ compact: true, names: ['new', 'old'], initialOpen: false });
    expect(screen.getByRole('button', { name: 'Scenes skill' }).textContent).toBe('2 skills');
    cleanup();
    show({ compact: true, names: [], initialOpen: false });
    expect(screen.getByRole('button', { name: 'Scenes skill' }).textContent).toBe('');
  });
  it('chips variant: one k-mini--on per selected enabled name; a disabled skill is gone from the row and the menu', () => {
    const c = show({ variant: 'chips', names: ['new', 'off', 'old'], initialOpen: false });
    expect(c.querySelectorAll('.k-mini--on')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Scenes skill' }).textContent).toBe('newold');
    cleanup();
    show({ variant: 'chips', names: ['off'] });
    expect(screen.queryByText('off')).toBeNull();
  });
});
