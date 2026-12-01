// Skill picker (11 §5, DL-68, Q21; not drawn, composed from drawn controls): a `k-sel` trigger "Scenes skill · 2" opening a `k-menu` with one
// `k-menu__item` per enabled skill, newest first, checked = `k-menu__item--on` + check. Choosing toggles and saves at once. Esc and an outside
// click close it. `compact` shows only the count ("2 skills") for the script node.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { openDestination } from '../store';
import { Icon } from '../shell/icons';
import type { SkillRowData } from './SkillList';
import { compactLabel, enabledSkills, nextIndex, pickerLabel, selectedNames, useSkillSelection, type SkillScope } from './useSkillSelection';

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
  const [open, setOpen] = useState(initialOpen);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = enabledSkills(rows);
  const picked = selectedNames(rows, names);
  const text = compact ? compactLabel(picked.length) : pickerLabel(label, picked.length);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent): void => {
      if (root.current !== null && !root.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const items = (): HTMLButtonElement[] => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []);
  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape' && open) {
      e.preventDefault();
      close();
    } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && open) {
      e.preventDefault();
      const all = items();
      const i = nextIndex(e.key, all.indexOf(document.activeElement as HTMLButtonElement), all.length);
      all[i]?.focus();
    }
  };
  const openMenu = (): void => {
    setOpen(true);
    queueMicrotask(() => items()[0]?.focus());
  };

  return (
    <div ref={root} onKeyDown={onKey} style={{ position: 'relative', display: 'inline-block' }}>
      {variant === 'chips' ? (
        <button ref={trigger} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? close() : openMenu())} style={{ display: 'flex', gap: 6, background: 'none', border: 0, padding: 0, cursor: 'pointer', alignItems: 'center' }}>
          {picked.map((n) => (
            <span key={n} className="k-mini k-mini--on">
              {n}
            </span>
          ))}
          {picked.length === 0 ? <Icon name="chevd" size={16} /> : null}
        </button>
      ) : (
        <button ref={trigger} type="button" className="k-sel" aria-haspopup="menu" aria-expanded={open} aria-label={compact ? label : undefined} onClick={() => (open ? close() : openMenu())}>
          {text === '' ? null : <span className="k-sel__main">{text}</span>}
          <Icon name="chevd" size={16} />
        </button>
      )}
      {open ? (
        <div className="k-menu" role="menu" aria-label={label} style={{ position: 'absolute', top: '100%', left: 0, zIndex: 10 }}>
          {list.length === 0 ? (
            <button type="button" className="k-menu__item" role="menuitem" disabled>
              <span>No skills yet</span>
            </button>
          ) : (
            list.map((s) => {
              const on = picked.includes(s.name);
              return (
                <button key={s.name} type="button" className={on ? 'k-menu__item k-menu__item--on' : 'k-menu__item'} role="menuitemcheckbox" aria-checked={on} onClick={() => onToggle(s.name)}>
                  <span>{s.name}</span>
                  {on ? <Icon name="check" size={16} /> : null}
                </button>
              );
            })
          )}
          <div className="k-menu__sep" role="separator" />
          <button type="button" className="k-menu__item" role="menuitem" onClick={() => { setOpen(false); onManage(); }}>
            <span>Manage skills</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** The connected picker: loads the enabled skills and the step's saved selection, saves with `skill.select` on each toggle. */
export function SkillPicker({ label, scope, compact, variant, onManage }: { label: string; scope: SkillScope; compact?: boolean; variant?: 'sel' | 'chips'; onManage?(): void }) {
  const { rows, names, toggle } = useSkillSelection(scope);
  return <SkillPickerView label={label} rows={rows} names={names} compact={compact ?? false} variant={variant ?? 'sel'} onToggle={toggle} onManage={onManage ?? (() => openDestination('skills'))} />;
}
