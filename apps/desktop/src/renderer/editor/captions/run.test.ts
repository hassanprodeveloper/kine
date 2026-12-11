import { emptyEditorProject, type EditorProject } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { clockLabel, languageName, modelLabel, transcribeTargets } from './run';

const F = 5000;
const video = (id: string, assetId: string, extra: object = {}) => ({ type: 'video' as const, id, name: id, startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, muted: false, origin: 'auto' as const, assetId, source: null, ...extra });

function project(): EditorProject {
  const p = emptyEditorProject();
  p.tracks.main.elements = [video('c0', 'a0'), video('c1', 'a1', { startTime: 48 * F }), video('c2', 'a0', { startTime: 96 * F })];
  return p;
}

describe('transcribeTargets', () => {
  it('lists each audible asset once, in timeline order', () => {
    expect(transcribeTargets(project())).toEqual(['a0', 'a1']);
  });
  it('skips muted and source-audio-off clips; none left means empty', () => {
    const p = project();
    p.tracks.main.elements = [video('c0', 'a0', { muted: true }), video('c1', 'a1', { sourceAudio: false })];
    expect(transcribeTargets(p)).toEqual([]);
  });
  it('never lists placeholders', () => {
    const p = project();
    p.tracks.main.elements = [{ type: 'placeholder', id: 'p', name: 'Generating…', startTime: 0, duration: 48 * F, trimStart: 0, trimEnd: 0, hidden: false, origin: 'auto' } as never];
    expect(transcribeTargets(p)).toEqual([]);
  });
});

describe('labels', () => {
  it('formats model sizes with one decimal', () => {
    expect(modelLabel({ name: 'Small', totalBytes: 483_000_000 })).toBe('Small · 483.0 MB');
    expect(modelLabel({ name: 'Large', totalBytes: 1_620_000_000 })).toBe('Large · 1.6 GB');
  });
  it('formats source time as m:ss and names languages', () => {
    expect(clockLabel(1700)).toBe('0:01');
    expect(clockLabel(65_000)).toBe('1:05');
    expect(languageName('auto')).toBe('Auto-detect');
    expect(languageName('en')).toBe('English');
  });
});
