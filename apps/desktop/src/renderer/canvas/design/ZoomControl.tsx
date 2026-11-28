// Zoom pill, k-zoom (ZoomControl.md; markup from reference/canvas-app-view.html), bottom-right of the canvas.
// Zoom out, the level (click resets to 100%, C1), zoom in. Range 10% to 400%.
import { Icon } from '../../shell/icons';

/** C1 range; the caller clamps. */
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 4;

export interface ZoomControlProps {
  /** 1 = 100%. */
  level: number;
  onZoomOut(): void;
  onZoomIn(): void;
  onReset(): void;
}

export function ZoomControl({ level, onZoomOut, onZoomIn, onReset }: ZoomControlProps) {
  return (
    <div style={{ position: 'absolute', right: 16, bottom: 16, zIndex: 'var(--z-canvas-ui)' }}>
      <div className="k-zoom">
        {/* The reference's minus glyph has no SCREEN-MAP key: no glyph. */}
        <button type="button" className="k-iconbtn" aria-label="Zoom out" onClick={onZoomOut} />
        <button type="button" className="k-btn k-btn--sm k-zoom__value" aria-label="Reset zoom to 100%" onClick={onReset}>
          {Math.round(level * 100)}%
        </button>
        <button type="button" className="k-iconbtn" aria-label="Zoom in" onClick={onZoomIn}>
          <Icon name="plus" size={16} />
        </button>
      </div>
    </div>
  );
}
