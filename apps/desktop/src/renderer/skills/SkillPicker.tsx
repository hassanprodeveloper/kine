// Skill picker (11 §5, DL-68, Q21; not drawn, composed from kit controls, A-U4-T04-1): a kit MenuTrigger + Menu (multiple selection) with one
// item per enabled skill, newest first, checked = selected. Choosing toggles and saves at once. Esc and an outside click close it and focus
// returns to the trigger. `compact` shows only the count ("2 skills") for the script node.
import { openDestination } from '../store';
import { Icon } from '../shell/icons';
import { Button, Menu, MenuItem, MenuSection, MenuTrigger, Separator } from '../ui/kit';
import type { SkillRowData } from './SkillList';
import styles from './Skills.module.css';
import { compactLabel, enabledSkills, pickerLabel, selectedNames, useSkillSelection, type SkillScope } from './useSkillSelection';

export interface SkillPickerViewProps {
  label: string;
  rows: readonly SkillRowData[];
  names: readonly string[];
  compact?: boolean;
  /** `chips`: the trigger is one `k-mini k-mini--on` per selected skill name (Generate sheet panel Skills row, Q21). */
  variant?: 'sel' | 'chips';
  /** Start open (specimen and markup tests). */
  initialOpen?: boolean;
  onToggle(name: string): void;
  onManage(): void;
}

export function SkillPickerView({ label, rows, names, compact = false, variant = 'sel', initialOpen = false, onToggle, onManage }: SkillPickerViewProps) {
  const list = enabledSkills(rows);
  const picked = selectedNames(rows, names);
  const text = compact ? compactLabel(picked.length) : pickerLabel(label, picked.length);
  return (
    <MenuTrigger defaultOpen={initialOpen}>
      {variant === 'chips' ? (
        <Button variant="quiet" aria-label={label}>
          <span className={styles.chips}>
            {picked.map((n) => (
              <span key={n} className="k-mini k-mini--on" data-testid="skill-chip">
                {n}
              </span>
            ))}
            {picked.length === 0 ? <Icon name="chevd" size={16} /> : null}
          </span>
        </Button>
      ) : (
        <Button variant="secondary" size="sm" {...(compact ? { 'aria-label': label } : {})}>
          {text === '' ? null : <span>{text}</span>}
          <Icon name="chevd" size={16} />
        </Button>
      )}
      <Menu>
        <MenuSection selectionMode="multiple" selectedKeys={picked}>
          {list.length === 0 ? (
            <MenuItem id="__none" isDisabled>
              No skills yet
            </MenuItem>
          ) : (
            list.map((s) => (
              <MenuItem key={s.name} id={s.name} textValue={s.name} onAction={() => onToggle(s.name)}>
                {s.name}
              </MenuItem>
            ))
          )}
        </MenuSection>
        <Separator />
        <MenuSection selectionMode="none" className={`react-aria-MenuSection ${styles.manage}`}>
          <MenuItem id="__manage" onAction={onManage}>
            Manage skills
          </MenuItem>
        </MenuSection>
      </Menu>
    </MenuTrigger>
  );
}

/** The connected picker: loads the enabled skills and the step's saved selection, saves with `skill.select` on each toggle. */
export function SkillPicker({ label, scope, compact, variant, onManage }: { label: string; scope: SkillScope; compact?: boolean; variant?: 'sel' | 'chips'; onManage?(): void }) {
  const { rows, names, toggle } = useSkillSelection(scope);
  return <SkillPickerView label={label} rows={rows} names={names} compact={compact ?? false} variant={variant ?? 'sel'} onToggle={toggle} onManage={onManage ?? (() => openDestination('skills'))} />;
}
