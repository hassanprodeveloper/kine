// Zoom pill, k-zoom (ZoomControl.md; markup from reference/canvas-app-view.html), bottom-right of the canvas.
// Zoom out, the level (click resets to 100%, C1), zoom in. Range 10% to 400%.
import { Button, Toolbar, Tooltip, TooltipTrigger } from '../../ui/kit';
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
      <Toolbar className="k-zoom" aria-label="Zoom">
        <TooltipTrigger>
          <Button variant="quiet" data-icon-only="" aria-label="Zoom out" onPress={onZoomOut}>
            <Icon name="minus" size={16} />
          </Button>
          <Tooltip placement="top">Zoom out</Tooltip>
        </TooltipTrigger>
        <TooltipTrigger>
          <Button variant="quiet" size="sm" className="k-zoom__value" aria-label="Reset zoom to 100%" onPress={onReset}>
            {Math.round(level * 100)}%
          </Button>
          <Tooltip placement="top">Reset zoom to 100%</Tooltip>
        </TooltipTrigger>
        <TooltipTrigger>
          <Button variant="quiet" data-icon-only="" aria-label="Zoom in" onPress={onZoomIn}>
            <Icon name="plus" size={16} />
          </Button>
          <Tooltip placement="top">Zoom in</Tooltip>
        </TooltipTrigger>
      </Toolbar>
    </div>
  );
}
