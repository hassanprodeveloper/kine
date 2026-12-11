import { emptyEditorProject, identityTransform } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../commands/types';
import { graphicElement, imageElement, imageName, insertElementCommand, stickerElement } from './elements';
import { updateElementCommand } from './update';
import { hexColor, WHITE } from '../render/graphics/params';
const GREEN = hexColor(0x00ff00);

const F = 5000;
const ctx = (t: number): EditContext => ({ fps: 24, currentTime: t, selectedIds: [] });

describe('overlay element factories (A-E6-7)', () => {
  it('imageElement, stickerElement and graphicElement start at the identity transform and opacity 1', () => {
    expect(imageElement('a1', 'Image 1')).toMatchObject({ type: 'image', assetId: 'a1', name: 'Image 1', transform: identityTransform(), opacity: 1, origin: 'user' });
    expect(stickerElement('shapes:star', 'Star')).toMatchObject({ type: 'sticker', stickerId: 'shapes:star', name: 'Star', transform: identityTransform(), opacity: 1 });
    const g = graphicElement('rectangle');
    expect(g).toMatchObject({ type: 'graphic', definitionId: 'rectangle', name: 'Rectangle', opacity: 1 });
    expect(g.type === 'graphic' && g.params).toMatchObject({ fill: WHITE, strokeWidth: 0 });
  });

  it('imageName is "Image n" with the smallest unused n', () => {
    const p = emptyEditorProject();
    expect(imageName(p)).toBe('Image 1');
    const a = insertElementCommand(imageElement('a1', imageName(p))).apply(p, ctx(0))!.project;
    expect(imageName(a)).toBe('Image 2');
  });

  it('a sticker lands on the same row after a graphic when the span is free, else on a new top row', () => {
    const p0 = emptyEditorProject();
    const a = insertElementCommand(graphicElement('rectangle')).apply(p0, ctx(0))!;
    expect(a.selection).toEqual(['graphic-1']);
    const b = insertElementCommand(stickerElement('shapes:star', 'Star')).apply(a.project, ctx(5 * 120000))!;
    expect(b.project.tracks.overlay).toHaveLength(1);
    expect(b.project.tracks.overlay[0]!.elements.map((e) => e.id)).toEqual(['graphic-1', 'sticker-1']);
    const c = insertElementCommand(stickerElement('shapes:star', 'Star')).apply(b.project, ctx(2 * F))!;
    expect(c.project.tracks.overlay).toHaveLength(2);
  });

  it('a params patch changes the graphic params in one command', () => {
    const a = insertElementCommand(graphicElement('rectangle')).apply(emptyEditorProject(), ctx(0))!.project;
    const r = updateElementCommand('graphic-1', { params: { fill: GREEN } }, 'Fill').apply(a, ctx(0))!;
    const el = r.project.tracks.overlay[0]!.elements[0]!;
    expect(el.type === 'graphic' && el.params.fill).toBe(GREEN);
  });
});
