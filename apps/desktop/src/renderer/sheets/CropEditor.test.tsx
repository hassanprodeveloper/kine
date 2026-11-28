import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { defaultPanelCrops, PanelCropsSchema } from '@kine/schema';
import { CropEditorView, dragBox, saveCrops } from './CropEditor';

const command = vi.fn(() => Promise.resolve({}));
vi.mock('../kine', () => ({ getKine: () => ({ command }) }));

describe('saveCrops', () => {
  it('sends look.update {lookId, panelCrops} on the project stream, clamped into the sheet', async () => {
    const crops = { ...defaultPanelCrops(), front: { x: 0.9, y: 0, w: 0.5, h: 1 } };
    await saveCrops('p1', 'l1', crops);
    expect(command).toHaveBeenCalledWith('look.update', { lookId: 'l1', panelCrops: { ...defaultPanelCrops(), front: { x: 0.5, y: 0, w: 0.5, h: 1 } } }, 'project:p1');
  });
});

const noop = () => undefined;
const base = { imageUrl: 'app-media://p/p1/as7', crops: defaultPanelCrops(), busy: false, error: null, onSave: noop, onReset: noop, onCancel: noop };

describe('dragBox', () => {
  const box = { x: 0.2, y: 0.1, w: 0.3, h: 0.4 };
  it('move shifts the box and keeps it inside the sheet', () => {
    const m = dragBox(box, 'move', 0.1, 0.2);
    expect(m.x).toBeCloseTo(0.3);
    expect(m.y).toBeCloseTo(0.3);
    expect(dragBox(box, 'move', 5, 5)).toEqual({ x: 0.7, y: 0.6, w: 0.3, h: 0.4 });
    expect(dragBox(box, 'move', -5, -5)).toEqual({ x: 0, y: 0, w: 0.3, h: 0.4 });
  });
  it('resize moves the bottom-right corner, never below the minimum or past the sheet edge', () => {
    const r = dragBox(box, 'resize', 0.1, -0.1);
    expect(r.w).toBeCloseTo(0.4);
    expect(r.h).toBeCloseTo(0.3);
    expect(dragBox(box, 'resize', 5, 5)).toEqual({ x: 0.2, y: 0.1, w: 0.8, h: 0.9 });
    expect(dragBox(box, 'resize', -5, -5)).toEqual({ x: 0.2, y: 0.1, w: 0.01, h: 0.01 });
  });
  it('every result satisfies the crop schema', () => {
    for (const [mode, dx, dy] of [['move', 3, -3], ['resize', 3, 3], ['resize', -3, 3]] as const) {
      const c = { ...defaultPanelCrops(), front: dragBox(box, mode, dx, dy) };
      expect(PanelCropsSchema.safeParse(c).success).toBe(true);
    }
  });
});

describe('CropEditorView', () => {
  it('shows the default thirds for a sheet without crops', () => {
    const html = renderToStaticMarkup(<CropEditorView {...base} />);
    expect(html).toContain('src="app-media://p/p1/as7"');
    expect(html).toMatch(/data-testid="crop-front"[^>]*left:0%;top:0%;width:33\.3[0-9]*%;height:100%/);
    expect(html).toMatch(/data-testid="crop-back"[^>]*left:33\.3/);
    expect(html).toMatch(/data-testid="crop-headshot"[^>]*left:66\.6/);
    for (const l of ['Front', 'Back', 'Headshot', 'Save', 'Reset']) expect(html).toContain(l);
  });
  it('shows a saved box and an error alert; disables Save while busy', () => {
    const crops = { ...defaultPanelCrops(), front: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 } };
    const html = renderToStaticMarkup(<CropEditorView {...base} crops={crops} busy error="boom" />);
    expect(html).toContain('data-box="0.1,0.2,0.3,0.4"');
    expect(html).toMatch(/role="alert"[^>]*>.*boom/);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Save<\/button>/);
  });
});
