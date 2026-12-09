import { describe, expect, it } from "vitest";
import { TICKS_PER_SECOND } from "./editor";
import { formatTimecode, frameOf, msToTicks, snapToFrame, ticksPerFrame, ticksToSeconds } from "./editor-time";

const FPS = [24, 25, 30] as const;

describe("editor-time", () => {
  it("ticksPerFrame", () => {
    expect(ticksPerFrame(24)).toBe(5000);
    expect(ticksPerFrame(25)).toBe(4800);
    expect(ticksPerFrame(30)).toBe(4000);
  });
  it("msToTicks / ticksToSeconds", () => {
    expect(msToTicks(1000)).toBe(TICKS_PER_SECOND);
    expect(msToTicks(0)).toBe(0);
    expect(msToTicks(0.004)).toBe(0);
    expect(msToTicks(0.005)).toBe(1);
    expect(ticksToSeconds(TICKS_PER_SECOND * 3)).toBe(3);
    expect(ticksToSeconds(0)).toBe(0);
  });
  for (const fps of FPS) {
    const f = ticksPerFrame(fps);
    it(`snapToFrame and frameOf at ${fps} fps`, () => {
      expect(snapToFrame(0, fps)).toBe(0);
      expect(frameOf(0, fps)).toBe(0);
      expect(snapToFrame(f - 1, fps)).toBe(f);
      expect(frameOf(f - 1, fps)).toBe(0);
      expect(snapToFrame(f + 1, fps)).toBe(f);
      expect(frameOf(f + 1, fps)).toBe(1);
      expect(snapToFrame(f, fps)).toBe(f);
      expect(frameOf(f, fps)).toBe(1);
      expect(snapToFrame(f / 2, fps)).toBe(f); // ties up
      expect(snapToFrame(f / 2 - 1, fps)).toBe(0);
    });
  }
  it("formatTimecode", () => {
    const t = (1 * 3600 + 2 * 60 + 3) * TICKS_PER_SECOND + 5 * ticksPerFrame(25);
    expect(formatTimecode(t, 25)).toBe("01:02:03:05");
    expect(formatTimecode(0, 24)).toBe("00:00:00:00");
    expect(formatTimecode(TICKS_PER_SECOND - 1, 30)).toBe("00:00:00:29");
  });
});
