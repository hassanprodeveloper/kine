// Floating canvas toolbar, k-ctoolbar (CanvasToolbar.md; markup from reference/canvas-app-view.html).
// Centered at the bottom of the canvas; the active tool is k-iconbtn--active. Seven tools or fewer.
import { Icon, type IconKey } from '../../shell/icons';
import { Tooltip } from '../../ui/Tooltip';

export interface CanvasTool {
  id: string;
  /** aria-label, from the reference. */
  label: string;
  /** SCREEN-MAP key; null draws no glyph (the reference glyph has no key). */
  icon: IconKey | null;
  /** A mode (Select, Hand) that stays active; actions (Fit, Redo) do not. */
  mode?: boolean;
  /** Key caps shown in the tooltip (G10: the tooltip repeats the label and adds only the key). */
  keys?: readonly string[];
}

/** Tools in order; 'sep' draws a k-ctoolbar__sep. */
export type CanvasToolbarItem = CanvasTool | 'sep';

export interface CanvasToolbarProps {
  items: readonly CanvasToolbarItem[];
  activeId: string;
  onPress(id: string): void;
}

export function CanvasToolbar({ items, activeId, onPress }: CanvasToolbarProps) {
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 16, display: 'flex', justifyContent: 'center', pointerEvents: 'none', zIndex: 'var(--z-canvas-ui)' }}>
      <div style={{ pointerEvents: 'auto' }}>
        <div className="k-ctoolbar" role="toolbar" aria-label="Canvas tools">
          {items.map((t, i) =>
            t === 'sep' ? (
              <span key={`sep-${i}`} className="k-ctoolbar__sep" />
            ) : (
              <Tooltip key={t.id} text={t.label} keys={t.keys}>
              <button
                type="button"
                className={t.id === activeId ? 'k-iconbtn k-iconbtn--active' : 'k-iconbtn'}
                aria-label={t.label}
                aria-pressed={t.mode === true ? t.id === activeId : undefined}
                onClick={() => onPress(t.id)}
              >
                {t.icon !== null && <Icon name={t.icon} size={18} />}
              </button>
              </Tooltip>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
