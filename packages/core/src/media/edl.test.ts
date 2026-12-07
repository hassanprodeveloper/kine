import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { timecode, writeEdl } from './edl';
import { fixture } from './__fixtures__/timeline';
import { writeFcpxml } from './fcpxml';

const golden = (n: string) => readFileSync(new URL(`./__fixtures__/${n}`, import.meta.url), 'utf8');

describe('writeEdl', () => {
  it('matches the golden file', () => expect(writeEdl(fixture())).toEqual([golden('timeline-24.edl')]));
  it('keeps 25 and 30 fps timecodes at a frame boundary', () => {
    expect(timecode(3600 * 25 + 24, 25)).toBe('01:00:00:24');
    expect(timecode(3600 * 25 + 25, 25)).toBe('01:00:01:00');
    expect(timecode(3600 * 30 + 29, 30)).toBe('01:00:00:29');
    expect(timecode(3600 * 30 + 30, 30)).toBe('01:00:01:00');
    expect(writeEdl(fixture(25))[0]).toContain('01:00:00:00 01:00:04:20');
  });
  it('splits 1000 events into two files with 8-char reels', () => {
    const events = Array.from({ length: 1000 }, () => ({ clipFile: 'a.mp4', reel: 'S0010101', durationFrames: 24, sceneLabel: 'S' }));
    const files = writeEdl({ title: 'T', fps: 24, events });
    expect(files).toHaveLength(2);
    expect(files[1]).toContain('001  S0010101');
    expect(files[1]!.match(/^\d{3} {2}/gm)).toHaveLength(1);
    expect(files[0]!.match(/^\d{3} {2}(\S{8}) /gm)!.every((l) => l.split(/\s+/)[1]!.length === 8)).toBe(true);
  });
  it('rejects a reel that is not 8 chars', () =>
    expect(() => writeEdl({ title: 'T', fps: 24, events: [{ clipFile: 'a', reel: 'S1', durationFrames: 1, sceneLabel: 'x' }] })).toThrow());
});

describe('writeFcpxml', () => {
  it('matches the golden file', () => expect(writeFcpxml(fixture())).toBe(golden('timeline-24.fcpxml')));
  it('is well-formed with relative media and frameDuration', () => {
    const x = writeFcpxml(fixture(30));
    expect(x).toContain('frameDuration="1/30s"');
    expect(x).toContain('src="./S01_SH01_T01.mp4"');
    expect(x.match(/<marker /g)).toHaveLength(2);
  });
});
