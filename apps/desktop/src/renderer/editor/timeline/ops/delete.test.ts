// Tests for the delete command (E3-T03a, A-E3-5). Upstream: commands/timeline/element/delete-elements.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { EditorProjectSchema, TICKS_PER_SECOND as S, emptyEditorProject, type EditorElement, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { createCommandManager } from '../../commands/manager';
import type { EditContext } from '../../commands/types';
import { deleteCommand } from './delete';

const ctx = (selectedIds: string[]): EditContext => ({ fps: 24, currentTime: 0, selectedIds });
const base = (id: string, startTime: number, duration: number) => ({ id, name: id, startTime, duration, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' as const });
const linked = (id: string, startTime: number, cardId: string): EditorElement =>
  ({ ...base(id, startTime, S), type: 'video', assetId: 'x', muted: false, source: { shotId: 's', cardId, takeId: 't', assetId: 'x' } }) as EditorElement;
function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [linked('a', 0, 'c1'), linked('b', S, 'c2'), { ...base('ph', 2 * S, S), type: 'placeholder', shotId: 's', sceneId: 'sc' }];
  p.tracks.overlay = [{ id: 'o1', name: 'O', muted: false, hidden: false, elements: [linked('a2', 0, 'c1'), { ...base('i', S, S), type: 'image', assetId: 'y' } as EditorElement] }];
  return p;
}

describe('deleteCommand', () => {
  it('removes selected elements, clears selection and skips placeholders', () => {
    const r = deleteCommand().apply(project(), ctx(['i', 'ph']))!;
    expect(r.project.tracks.overlay[0]!.elements.map((e) => e.id)).toEqual(['a2']);
    expect(r.project.tracks.main.elements.map((e) => e.id)).toEqual(['a', 'b', 'ph']);
    expect(r.selection).toEqual([]);
    expect(r.project.excluded).toEqual([]);
    expect(deleteCommand().apply(project(), ctx(['ph']))).toBeNull();
    expect(deleteCommand().apply(project(), ctx([]))).toBeNull();
    expect(deleteCommand().label).toBe('Delete');
  });
  it('excludes a pair only when its last linked element goes', () => {
    const one = deleteCommand().apply(project(), ctx(['a']))!;
    expect(one.project.excluded).toEqual([]);
    const both = deleteCommand().apply(project(), ctx(['a', 'a2']))!;
    expect(both.project.excluded).toEqual([{ shotId: 's', cardId: 'c1' }]);
    const b = deleteCommand().apply(project(), ctx(['b']))!;
    expect(b.project.excluded).toEqual([{ shotId: 's', cardId: 'c2' }]);
    expect(() => EditorProjectSchema.parse(both.project)).not.toThrow();
  });
  it('undo removes the exclusion and restores the element at its index', () => {
    let cur = project();
    const m = createCommandManager(() => cur);
    cur = (m.execute(deleteCommand(), ctx(['a']))! as { project: EditorProject }).project;
    cur = (m.execute(deleteCommand(), ctx(['b']))! as { project: EditorProject }).project;
    expect(cur.excluded).toEqual([{ shotId: 's', cardId: 'c2' }]);
    cur = m.undo()!.project;
    expect(cur.excluded).toEqual([]);
    expect(cur.tracks.main.elements.map((e) => e.id)).toEqual(['b', 'ph']);
    cur = m.undo()!.project;
    expect(cur.tracks.main.elements.map((e) => e.id)).toEqual(['a', 'b', 'ph']);
    expect(() => EditorProjectSchema.parse(cur)).not.toThrow();
  });
});
