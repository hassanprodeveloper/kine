// Floating canvas toolbar, k-ctoolbar (CanvasToolbar.md; markup from reference/canvas-app-view.html).
// Bottom left, 12 px right of the minimap (DL-90); where the minimap starts when it is hidden (C9).
import { Icon, type IconKey } from '../../shell/icons';
import { MINIMAP_MIN_WINDOW } from './Minimap';
import { useEffect, useState } from 'react';
import { Button, Keyboard, Separator, Toolbar, Tooltip, TooltipTrigger } from '../../ui/kit';

export interface CanvasTool {
  id: string;
  /** aria-label, from the reference. */
  label: string;
  /** SCREEN-MAP key; null draws no glyph (the reference glyph has no key). */
  icon: IconKey | null;
  /** Key caps shown in the tooltip (G10: the tooltip repeats the label and adds only the key). */
  keys?: readonly string[];
  /** Disabled button (Undo and Redo while their stack is empty). */
  disabled?: boolean;
}

/** Tools in order; 'sep' draws a k-ctoolbar__sep. */
export type CanvasToolbarItem = CanvasTool | 'sep';

export interface CanvasToolbarProps {
  items: readonly CanvasToolbarItem[];
  onPress(id: string): void;
}

/** Minimap left 16 + width 176 (border-box) + 12 gap. */
const LEFT_BESIDE_MINIMAP = 204;
const LEFT_NO_MINIMAP = 16;

export function CanvasToolbar({ items, onPress }: CanvasToolbarProps) {
  const isWide = (): boolean => typeof window === 'undefined' || window.innerWidth >= MINIMAP_MIN_WINDOW;
  const [wide, setWide] = useState(isWide);
  useEffect(() => {
    const on = () => setWide(isWide());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return (
    <div style={{ position: 'absolute', left: wide ? LEFT_BESIDE_MINIMAP : LEFT_NO_MINIMAP, bottom: 16, zIndex: 'var(--z-canvas-ui)' }}>
      <Toolbar className="k-ctoolbar" aria-label="Canvas tools">
        {items.map((t, i) =>
          t === 'sep' ? (
            <Separator key={`sep-${i}`} orientation="vertical" />
          ) : (
            <TooltipTrigger key={t.id}>
              <Button variant="quiet" data-icon-only="" aria-label={t.label} isDisabled={t.disabled === true} onPress={() => onPress(t.id)}>
                {t.icon !== null && <Icon name={t.icon} size={18} />}
              </Button>
              <Tooltip placement="top">
                {t.label}
                {t.keys?.map((k, ki) => (
                  <Keyboard key={k} style={ki === 0 ? { marginInlineStart: 'var(--spacing-2)' } : undefined}>{k}</Keyboard>
                ))}
              </Tooltip>
            </TooltipTrigger>
          ),
        )}
      </Toolbar>
    </div>
  );
}
