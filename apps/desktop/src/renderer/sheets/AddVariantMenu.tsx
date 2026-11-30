// The dashed "+ Look" / "+ Variant" chip and its menu (W13; reference/canvas-node-spec.html "+ Look / + Variant menu",
// components/Menu.md): "Generate with AI" and "Upload sheet from this computer". G2: click opens, arrows move, Enter
// selects, Esc closes and returns focus to the chip. The menu is portalled and placed from the chip's rectangle: a flow
// node is transformed, so `position: fixed` inside it would be relative to the node (as in Dialog.tsx).
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMenuKeys } from '../home/studio/menu-keys';
import { Icon } from '../shell/icons';
import { pressKey } from '../ui/pressKey';

export interface AddVariantMenuProps {
  /** "+ Look" on characters, "+ Variant" on locations and props. */
  label: string;
  disabled?: boolean;
  onGenerate(): void;
  onUpload(): void;
}

export function AddVariantMenu({ label, disabled = false, onGenerate, onUpload }: AddVariantMenuProps) {
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const open = at !== null;
  const close = (): void => setAt(null);
  const keys = useMenuKeys(open, close, chip);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent): void => {
      const target = e.target as Node;
      if (keys.menu.current?.contains(target) === true || chip.current?.contains(target) === true) return;
      setAt(null);
    };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open, keys.menu]);

  const toggle = (): void => {
    if (disabled) return;
    if (open) return close();
    const r = chip.current?.getBoundingClientRect();
    if (r !== undefined) setAt({ left: r.left, top: r.bottom + 4 });
  };
  const choose = (run: () => void) => (): void => {
    close();
    chip.current?.focus();
    run();
  };

  return (
    <>
      <span
        ref={chip}
        className="k-mini k-mini--add nodrag"
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-disabled={disabled}
        aria-label={label === '+ Look' ? 'Add look' : 'Add variant'}
        data-testid="add-variant-chip"
        onClick={toggle}
        onKeyDown={(e) => pressKey(e, toggle)}
      >
        {label}
      </span>
      {open
        ? createPortal(
            <div
              ref={keys.menu}
              className="k-menu"
              role="menu"
              aria-label={label === '+ Look' ? 'Add look' : 'Add variant'}
              onKeyDown={keys.onKeyDown}
              style={{ position: 'fixed', left: at.left, top: at.top, zIndex: 'var(--z-popover)' }}
            >
              <button className="k-menu__item" role="menuitem" type="button" onClick={choose(onGenerate)}>
                <Icon name="sparkle" size={15} />
                <span>Generate with AI</span>
              </button>
              <button className="k-menu__item" role="menuitem" type="button" onClick={choose(onUpload)}>
                <Icon name="upload" size={15} />
                <span>Upload sheet from this computer</span>
              </button>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
