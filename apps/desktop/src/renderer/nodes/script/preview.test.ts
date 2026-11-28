import { describe, expect, it } from 'vitest';
import { SCRIPT } from '../../fixtures/canvas-data';
import { PREVIEW_LINES, previewRuns, scriptCounts } from './preview';

describe('Script node preview', () => {
  it('reproduces the reference excerpt runs from its plain text', () => {
    const text = SCRIPT.preview.map((r) => r.text).join('');
    expect(previewRuns(text)).toEqual(SCRIPT.preview);
  });

  it('keeps the first seven lines; null keeps every line', () => {
    const text = Array.from({ length: 9 }, (_, i) => `a${i}`).join('\n');
    expect(previewRuns(text).map((r) => r.text).join('').split('\n')).toHaveLength(PREVIEW_LINES);
    expect(previewRuns(text, null).map((r) => r.text).join('')).toBe(text);
  });

  it('bolds upper-case lines (sluglines, cues) only; CRLF and trailing newlines are normalised', () => {
    expect(previewRuns('EXT. PIER - NIGHT\r\nBEX\r\n(beat) Hi.\r\n\r\n')).toEqual([
      { text: 'EXT. PIER - NIGHT', strong: true },
      { text: '\n' },
      { text: 'BEX', strong: true },
      { text: '\n(beat) Hi.' },
    ]);
    expect(previewRuns('123\n')).toEqual([{ text: '123' }]);
  });

  it('counts scenes, characters and locations (props are not counted)', () => {
    const subjects = [{ kind: 'character' }, { kind: 'character' }, { kind: 'location' }, { kind: 'prop' }];
    expect(scriptCounts(64, subjects)).toEqual(['64 scenes', '2 characters', '1 location']);
    expect(scriptCounts(1, [])).toEqual(['1 scene', '0 characters', '0 locations']);
  });
});
