// Model chip (DL-93, A-93): a `k-chip` button that opens a `k-menu` of the usable video models, on the live video card.
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../../shell/icons';
import { useFadeIn } from '../../shell/menu-fade';
import css from './ModelChip.module.css';

export interface ModelChipItem {
  id: string;
  name: string;
  /** The model that applies when the shot has none: marked "Default". */
  isDefault: boolean;
  /** The shot's own model. */
  selected: boolean;
}

export interface ModelChipProps {
  label: string;
  items: readonly ModelChipItem[];
  open: boolean;
  onOpenChange(open: boolean): void;
  onPick(id: string): void;
  disabled?: boolean;
}

function Pop({ children }: { children: ReactNode }) {
  const on = useFadeIn();
  return <div className={`${css['pop']} ${on ? css['popOn'] : ''}`}>{children}</div>;
}

export function ModelChip({ label, items, open, onOpenChange, onPick, disabled = false }: ModelChipProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    const onDown = (e: MouseEvent): void => {
      if (ref.current !== null && !ref.current.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, onOpenChange]);
  return (
    <div ref={ref} className={`nodrag ${css['anchor']}`}>
      <button type="button" className="k-chip" data-testid="model-chip" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => onOpenChange(!open)}>
        {label}
        <Icon name="chevd" size={14} />
      </button>
      {open ? (
        <Pop>
          <div className="k-menu" role="menu" aria-label="Video model" data-testid="model-menu">
            {items.length === 0 ? <div className="k-menu__head">No video model is available</div> : null}
            {items.map((m) => (
              <button key={m.id} type="button" role="menuitem" className={`k-menu__item${m.selected ? ' k-menu__item--on' : ''}`} onClick={() => onPick(m.id)}>
                <span>{m.name}</span>
                {m.isDefault ? <span className={css['tag']}>Default</span> : null}
              </button>
            ))}
          </div>
        </Pop>
      ) : null}
    </div>
  );
}
