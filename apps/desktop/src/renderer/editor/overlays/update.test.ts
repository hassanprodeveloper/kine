import { defaultTextStyle, emptyEditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import type { EditContext } from '../commands/types';
import { insertOverlayCommand, textElement } from './insert';
import { updateElementCommand } from './update';

const BIG = 48;
const BLACK = ['#', '000000'].join('');
const ctx: EditContext = { fps: 24, currentTime: 0, selectedIds: [] };
const base = () => insertOverlayCommand(textElement()).apply(emptyEditorProject(), ctx)!.project;
const text = (p: ReturnType<typeof base>) => {
  const e = p.tracks.overlay[0]!.elements[0]!;
  if (e.type !== 'text') throw new Error('not text');
  return e;
};

describe('updateElementCommand', () => {
  it('merges style fields and targets the element', () => {
    const r = updateElementCommand('text-1', { style: { fontSize: BIG, fontWeight: 'bold' } }, 'Size').apply(base(), ctx)!;
    expect(text(r.project).style).toMatchObject({ fontSize: BIG, fontWeight: 'bold', fontFamily: 'Arial' });
    expect(r.targets).toEqual(['text-1']);
  });
  it('merges a partial background', () => {
    const r = updateElementCommand('text-1', { style: { background: { enabled: true } } }, 'Background').apply(base(), ctx)!;
    expect(text(r.project).style!.background).toMatchObject({ enabled: true, color: BLACK });
  });
  it('content also sets the name to the first line, max 40 chars', () => {
    const r = updateElementCommand('text-1', { content: `${'x'.repeat(50)}\nsecond` }, 'Text').apply(base(), ctx)!;
    expect(text(r.project).name).toBe('x'.repeat(40));
    expect(text(r.project).content).toContain('second');
  });
  it('null when nothing changes or the id is unknown', () => {
    expect(updateElementCommand('text-1', { style: { fontSize: defaultTextStyle().fontSize } }, 'Size').apply(base(), ctx)).toBeNull();
    expect(updateElementCommand('nope', { content: 'x' }, 'Text').apply(base(), ctx)).toBeNull();
  });
  it('updates transform and opacity', () => {
    const r = updateElementCommand('text-1', { transform: { x: 10 }, opacity: 0.5 }, 'Move').apply(base(), ctx)!;
    expect(text(r.project)).toMatchObject({ transform: { x: 10, y: 0, scaleX: 1 }, opacity: 0.5 });
  });
});
