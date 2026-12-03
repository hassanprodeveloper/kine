import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SkillRowData } from './SkillList';
import { SkillPickerView } from './SkillPicker';

const row = (name: string, addedAt: string, enabled = true): SkillRowData => ({ name, description: 'd', instructions: '', builtIn: false, enabled, addedAt });
const ROWS = [row('old', '2026-01-01'), row('off', '2026-02-01', false), row('new', '2026-03-01')];
const noop = (): void => undefined;
const html = (p: Partial<React.ComponentProps<typeof SkillPickerView>>): string => renderToStaticMarkup(<SkillPickerView label="Scenes skill" rows={ROWS} names={['new', 'off']} initialOpen onToggle={noop} onManage={noop} {...p} />);

describe('SK1 skill picker markup', () => {
  it('trigger shows the label and the enabled selected count; disabled skills are not listed', () => {
    const h = html({});
    expect(h).toContain('Scenes skill · 1');
    expect(h).not.toContain('>off<');
    expect(h.indexOf('>new<')).toBeLessThan(h.indexOf('>old<'));
  });
  it('a checked item is k-menu__item--on with the check icon', () => {
    const h = html({});
    expect(h).toContain('k-menu__item k-menu__item--on');
    expect(h).toContain('lucide-check');
  });
  it('empty list: a disabled "No skills yet" and "Manage skills"', () => {
    const h = html({ rows: [], names: [] });
    expect(h).toContain('No skills yet');
    expect(h).toContain('disabled=""');
    expect(h).toContain('Manage skills');
  });
  it('compact shows "N skills" only, and nothing for 0', () => {
    expect(html({ compact: true, names: ['new', 'old'], initialOpen: false })).toContain('2 skills');
    expect(html({ compact: true, names: [], initialOpen: false })).not.toContain('k-sel__main');
  });
  it('chips variant: one k-mini--on per selected enabled name; a disabled skill is gone from the row and the menu', () => {
    const h = html({ variant: 'chips', names: ['new', 'off', 'old'], initialOpen: false });
    expect(h.match(/k-mini k-mini--on/g)).toHaveLength(2);
    expect(h).toContain('>new<');
    expect(h).not.toContain('off');
    expect(html({ variant: 'chips', names: ['off'] })).not.toContain('>off<');
  });
});
