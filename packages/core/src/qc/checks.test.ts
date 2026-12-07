import { describe, expect, it } from 'vitest';
import { blackArgs, evaluateQc, loudnessArgs, parseBlack, parseLoudness, parseSilence, silenceArgs, type QcMeasured } from './checks';
import { QC_THRESHOLDS } from './thresholds';

const BLACK = `[blackdetect @ 0x1] black_start:1 black_end:2.04 black_duration:1.04\n[blackdetect @ 0x1] black_start:2.5 black_end:3 black_duration:0.5\n`;
const SILENCE = `[silencedetect @ 0x2] silence_start: 1.5\n[silencedetect @ 0x2] silence_end: 2.75 | silence_duration: 1.25\n[silencedetect @ 0x2] silence_start: 3.5\n`;
const LOUD = `[Parsed_ebur128_0 @ 0x3] t: 0.1  TARGET:-23 LUFS    M: -30.0 S: -30.0     I: -30.0 LUFS       LRA:   0.0 LU
[Parsed_ebur128_0 @ 0x3] Summary:

  Integrated loudness:
    I:         -17.4 LUFS
    Threshold: -27.4 LUFS

  Loudness range:
    LRA:         0.0 LU
`;
const base: QcMeasured = { durationMs: 2000, hasAudio: true, black: [], silences: [], integratedLufs: -16 };
const shot = { duration_sec: 2 };
const checks = (m: Partial<QcMeasured>) => evaluateQc({ ...base, ...m }, shot, QC_THRESHOLDS).map((f) => f.check);

describe('parsers', () => {
  it('blackdetect', () => {
    expect(parseBlack(BLACK)).toEqual([{ startMs: 1000, durationMs: 1040 }, { startMs: 2500, durationMs: 500 }]);
    expect(parseBlack('frame=1\n')).toEqual([]);
  });
  it('silencedetect, closing an open silence at the end of the clip', () => {
    expect(parseSilence(SILENCE, 5000)).toEqual([{ startMs: 1500, durationMs: 1250 }, { startMs: 3500, durationMs: 1500 }]);
    expect(parseSilence('nothing', 5000)).toEqual([]);
  });
  it('ebur128 reads the Summary block, not the per-frame lines', () => {
    expect(parseLoudness(LOUD)).toBe(-17.4);
    expect(parseLoudness('no summary I: -3.0 LUFS')).toBeNull();
    expect(parseLoudness('Summary:\n    I:         -inf LUFS')).toBeNull();
  });
  it('argument builders carry the thresholds', () => {
    expect(blackArgs('a.mp4').join(' ')).toContain('blackdetect=d=0.5:pix_th=0.1');
    expect(silenceArgs('a.mp4').join(' ')).toContain('silencedetect=n=-50dB:d=1');
    expect(loudnessArgs('a.mp4')).toContain('ebur128');
  });
});

describe('evaluateQc', () => {
  it('black at, over and under 0.5 s', () => {
    expect(checks({ black: [{ startMs: 0, durationMs: 500 }] })).toEqual(['black_frames']);
    expect(checks({ black: [{ startMs: 0, durationMs: 800 }] })).toEqual(['black_frames']);
    expect(checks({ black: [{ startMs: 0, durationMs: 499 }] })).toEqual([]);
    const f = evaluateQc({ ...base, black: [{ startMs: 2400, durationMs: 800 }] }, { duration_sec: 2 }, QC_THRESHOLDS)[0]!;
    expect(f).toMatchObject({ severity: 'error', message: 'Black for 0.8 s at 2.4 s', atMs: 2400, durationMs: 800, value: 0.8 });
  });
  it('duration at, over and under the 0.5 s tolerance', () => {
    expect(checks({ durationMs: 2500 })).toEqual([]);
    expect(checks({ durationMs: 2501 })).toEqual(['duration_mismatch']);
    expect(checks({ durationMs: 1499 })).toEqual(['duration_mismatch']);
    expect(checks({ durationMs: 1500 })).toEqual([]);
  });
  it('loudness at, over and under -16 +- 3', () => {
    expect(checks({ integratedLufs: -19 })).toEqual([]);
    expect(checks({ integratedLufs: -13 })).toEqual([]);
    expect(checks({ integratedLufs: -19.1 })).toEqual(['loudness_off']);
    expect(checks({ integratedLufs: -12.9 })).toEqual(['loudness_off']);
    expect(checks({ integratedLufs: null })).toEqual([]);
  });
  it('silence at, over and under 1.0 s', () => {
    expect(checks({ silences: [{ startMs: 0, durationMs: 1000 }] })).toEqual(['silence_gap']);
    expect(checks({ silences: [{ startMs: 0, durationMs: 1500 }] })).toEqual(['silence_gap']);
    expect(checks({ silences: [{ startMs: 0, durationMs: 999 }] })).toEqual([]);
  });
  it('skips audio checks without an audio stream', () => {
    expect(checks({ hasAudio: false, integratedLufs: -40, silences: [{ startMs: 0, durationMs: 2000 }] })).toEqual([]);
  });
});
