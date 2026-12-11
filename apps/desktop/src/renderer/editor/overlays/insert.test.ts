import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { createCommandManager } from '../commands/manager';
import type { EditContext } from '../commands/types';
import { insertOverlayCommand, textElement } from './insert';

const F = 5000;
const ctx = (t: number): EditContext => ({ fps: 24, currentTime: t, selectedIds: [] });
const withMain = () => {
  const p = emptyEditorProject();
  p.tracks.main.elements = [{ type: 'video', id: 'c0', name: 'c0', startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto', assetId: 'a', source: null }];
  return p;
};

describe('insertOverlayCommand', () => {
  it('creates a new top track "Overlay 1" when there is none, at the snapped playhead, with defaults', () => {
    const r = insertOverlayCommand(textElement()).apply(withMain(), ctx(2 * F + 10))!;
    expect(r.project.tracks.overlay.map((t) => t.name)).toEqual(['Overlay 1']);
    const el = r.project.tracks.overlay[0]!.elements[0]!;
    expect(el).toMatchObject({ id: 'text-1', type: 'text', name: 'Default text', startTime: 2 * F, duration: 600000, origin: 'user', opacity: 1 });
    expect(r.targets).toEqual(['text-1']);
    expect(r.selection).toEqual(['text-1']);
  });
  it('places on the free top overlay', () => {
    const p = withMain();
    const first = insertOverlayCommand(textElement()).apply(p, ctx(0))!.project;
    const r = insertOverlayCommand(textElement('B')).apply(first, ctx(700000))!;
    expect(r.project.tracks.overlay).toHaveLength(1);
    expect(r.project.tracks.overlay[0]!.elements.map((e) => e.id)).toEqual(['text-1', 'text-2']);
  });
  it('an occupied top overlay gets a new top track; names fill the smallest n', () => {
    const first = insertOverlayCommand(textElement()).apply(withMain(), ctx(0))!.project;
    const r = insertOverlayCommand(textElement()).apply(first, ctx(F))!;
    expect(r.project.tracks.overlay.map((t) => t.id)).toEqual(['overlay-2', 'overlay-1']);
    expect(r.project.tracks.overlay[0]!.name).toBe('Overlay 2');
    const gap = structuredClone(r.project);
    gap.tracks.overlay = gap.tracks.overlay.filter((t) => t.id !== 'overlay-1').map((t) => ({ ...t, elements: [{ ...t.elements[0]!, id: 'text-9' }] }));
    const r2 = insertOverlayCommand(textElement()).apply(gap, ctx(F))!;
    expect(r2.project.tracks.overlay.map((t) => t.id)).toEqual(['overlay-1', 'overlay-2']);
  });
  it('undo removes the element and the created track', () => {
    let project: EditorProject = withMain();
    const m = createCommandManager(() => project);
    const a = m.execute(insertOverlayCommand(textElement()), ctx(0));
    expect(a).not.toBe(false);
    if (a !== false) project = a.project;
    expect(project.tracks.overlay).toHaveLength(1);
    const u = m.undo();
    if (u !== null) project = u.project;
    expect(project.tracks.overlay).toHaveLength(0);
  });
});
