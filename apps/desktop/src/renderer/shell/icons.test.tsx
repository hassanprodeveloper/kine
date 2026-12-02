import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Maximize, MapPin, Minus, Package, Workflow } from 'lucide-react';
import { ICONS, Icon } from './icons';
import { ZoomControl } from '../canvas/design/ZoomControl';
import { CanvasToolbar } from '../canvas/design/CanvasToolbar';
import { TOOLBAR_ITEMS } from '../canvas/RootCanvas';

describe('DL-79 glyph keys', () => {
  it('maps the five keys', () => {
    expect(ICONS.fit).toBe(Maximize);
    expect(ICONS.tidy).toBe(Workflow);
    expect(ICONS.minus).toBe(Minus);
    expect(ICONS.mappin).toBe(MapPin);
    expect(ICONS.package).toBe(Package);
    expect(renderToStaticMarkup(<Icon name="fit" size={18} />)).toContain('k-icon');
  });

  it('toolbar items and zoom out render an svg k-icon and keep their aria-label', () => {
    const bar = renderToStaticMarkup(<CanvasToolbar items={TOOLBAR_ITEMS} onPress={() => undefined} />);
    for (const label of ['Fit to screen', 'Tidy up']) {
      expect(bar).toMatch(new RegExp(`aria-label="${label}"[^>]*><svg[^>]*k-icon`));
    }
    const zoom = renderToStaticMarkup(<ZoomControl level={1} onZoomOut={() => undefined} onZoomIn={() => undefined} onReset={() => undefined} />);
    expect(zoom).toMatch(/aria-label="Zoom out"[^>]*><svg[^>]*k-icon/);
  });
});
