import { describe, expect, it } from 'vitest';
import { createDiskMonitor, diskLevel, type PausableTracker } from './disk';

const GB = 1024 ** 3;

describe('diskLevel', () => {
  it('thresholds: warn < 20 GB, pause < 2 GB or < 2 x next download', () => {
    expect(diskLevel(50 * GB)).toBe('ok');
    expect(diskLevel(19 * GB)).toBe('warn');
    expect(diskLevel(1 * GB)).toBe('pause');
    expect(diskLevel(10 * GB, 6 * GB)).toBe('pause');
    expect(diskLevel(10 * GB, 4 * GB)).toBe('warn');
  });
});

function rig(initial: number) {
  let free = initial;
  let reason: 'offline' | 'disk_full' | null = null;
  const log: string[] = [];
  const tracker: PausableTracker = {
    pause: (r) => (log.push('pause'), (reason = r)),
    resume: () => (log.push('resume'), (reason = null)),
    stats: () => ({ pauseReason: reason }),
  };
  const timers: Array<() => void> = [];
  const monitor = createDiskMonitor({
    tracker: () => tracker,
    freeBytes: () => Promise.resolve(free),
    timers: { setTimeout: (cb) => (timers.push(cb), timers.length), clearTimeout: () => undefined },
  });
  return { monitor, log, timers, setFree: (n: number) => (free = n), setReason: (r: 'offline') => (reason = r) };
}

describe('disk monitor (fake statfs)', () => {
  it('pauses for the next expected download size (< 2 x)', async () => {
    const r = rig(10 * GB);
    expect(await r.monitor.check(6 * GB)).toBe('pause');
    expect(r.log).toEqual(['pause']);
  });
  it('under 2 GB pauses with disk_full, and recovery resumes', async () => {
    const r = rig(1 * GB);
    await r.monitor.check();
    expect(r.log).toEqual(['pause']);
    await r.monitor.check(); // already paused: no second pause
    r.setFree(30 * GB);
    await r.monitor.check();
    expect(r.log).toEqual(['pause', 'resume']);
  });
  it('never resumes an offline pause nor overrides it', async () => {
    const r = rig(1 * GB);
    r.setReason('offline');
    await r.monitor.check();
    r.setFree(30 * GB);
    await r.monitor.check();
    expect(r.log).toEqual([]);
  });
  it('re-checks every 60 s while active and stops on stop()', async () => {
    const r = rig(1 * GB);
    r.monitor.start();
    expect(r.timers).toHaveLength(1);
    r.timers[0]!();
    await new Promise((res) => setTimeout(res, 0));
    expect(r.log).toEqual(['pause']);
    expect(r.timers).toHaveLength(2);
    r.monitor.stop();
    r.timers[1]!();
    await new Promise((res) => setTimeout(res, 0));
    expect(r.timers).toHaveLength(2);
  });
});
