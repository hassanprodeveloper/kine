import { describe, expect, it } from 'vitest';
import { parseSubtitleFile } from './parse';

describe('SRT', () => {
  it('reads , and . milliseconds', () => {
    const r = parseSubtitleFile({ fileName: 'a.SRT', input: '1\n00:00:01,500 --> 00:00:03,000\nHello\n\n2\n00:00:04.250 --> 00:00:05.250\nWorld\nline two\n' });
    expect(r.captions).toEqual([
      { text: 'Hello', startTime: 1.5, duration: 1.5 },
      { text: 'World\nline two', startTime: 4.25, duration: 1 },
    ]);
    expect(r.skippedCueCount).toBe(0);
  });
  it('skips and counts a malformed cue', () => {
    const r = parseSubtitleFile({ fileName: 'a.srt', input: '1\nnot a time\nText\n\n2\n00:00:01,000 --> 00:00:02,000\nOk\n' });
    expect(r.captions).toHaveLength(1);
    expect(r.skippedCueCount).toBe(1);
  });
});

const ASS = `[Script Info]
PlayResX: 1920
PlayResY: 1080

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Verdana,54,&H0000FFFF,&H000000FF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,2,0,8,10,10,20,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:01.00,0:00:02.50,Default,,0,0,0,,Hi {\\i1}there
`;

describe('ASS', () => {
  it('maps dialogue and style overrides', () => {
    const r = parseSubtitleFile({ fileName: 'a.ass', input: ASS });
    expect(r.captions).toHaveLength(1);
    const c = r.captions[0]!;
    expect(c).toMatchObject({ text: 'Hi there', startTime: 1, duration: 1.5 });
    expect(c.style).toMatchObject({ fontFamily: 'Verdana', fontSizeRatioOfPlayHeight: 0.05, color: `#${'ffff'}00`, fontWeight: 'bold', textAlign: 'center', placement: { verticalAlign: 'top' } });
  });
  it('warns once per ignored style field', () => {
    const r = parseSubtitleFile({ fileName: 'a.ass', input: ASS });
    expect(r.warnings).toContain('Ignored ASS style field: outline');
    expect(r.warnings).not.toContain('Ignored ASS style field: shadow');
    expect(r.warnings.filter((w) => w.startsWith('Ignored ASS style field')).length).toBe(1);
  });
});

describe('format', () => {
  it('refuses an unknown extension', () => {
    expect(() => parseSubtitleFile({ fileName: 'a.vtt', input: '' })).toThrow('Unsupported subtitle format');
  });
});
