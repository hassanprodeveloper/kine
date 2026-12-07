// Disk-full pause (10 §11 "Disk check", 09 §2): free space under the pause threshold pauses downloads and submits
// with reason `disk_full`; recovery resumes them. Checked before each download/export and every 60 s while active.
import { statfs } from 'node:fs/promises';

export const WARN_FREE_BYTES = 20 * 1024 ** 3;
export const PAUSE_FREE_BYTES = 2 * 1024 ** 3;
export const DISK_CHECK_INTERVAL_MS = 60_000;

export type DiskLevel = 'ok' | 'warn' | 'pause';

/** Pause when free < 2 GB or < 2 x the next expected download; warn when free < 20 GB. */
export function diskLevel(freeBytes: number, nextDownloadBytes = 0): DiskLevel {
  if (freeBytes < PAUSE_FREE_BYTES || freeBytes < 2 * nextDownloadBytes) return 'pause';
  return freeBytes < WARN_FREE_BYTES ? 'warn' : 'ok';
}

export async function freeBytesAt(dir: string): Promise<number> {
  const s = await statfs(dir);
  return s.bavail * s.bsize;
}

/** The part of the tracker the monitor drives. */
export interface PausableTracker {
  pause(reason: 'disk_full'): void;
  resume(): void;
  stats(): { pauseReason: 'offline' | 'disk_full' | null };
}

export interface DiskMonitorDeps {
  tracker(): PausableTracker | undefined;
  /** Free bytes on the volume of the active project(s); undefined when no project is active. */
  freeBytes(): Promise<number | undefined>;
  timers: { setTimeout(cb: () => void, ms: number): unknown; clearTimeout(h: unknown): void };
  nextDownloadBytes?(): number;
}

export interface DiskMonitor {
  /** Checks now: pauses the tracker when low, resumes it (only a `disk_full` pause) when recovered. Returns the level. */
  check(nextDownloadBytes?: number): Promise<DiskLevel | undefined>;
  start(): void;
  stop(): void;
}

export function createDiskMonitor(deps: DiskMonitorDeps): DiskMonitor {
  let timer: unknown;
  let running = false;
  const check: DiskMonitor['check'] = async (nextBytes) => {
    const free = await deps.freeBytes().catch(() => undefined);
    if (free === undefined) return undefined;
    const level = diskLevel(free, nextBytes ?? deps.nextDownloadBytes?.() ?? 0);
    const tracker = deps.tracker();
    if (tracker !== undefined) {
      const reason = tracker.stats().pauseReason;
      if (level === 'pause' && reason === null) tracker.pause('disk_full');
      else if (level !== 'pause' && reason === 'disk_full') tracker.resume();
    }
    return level;
  };
  const tick = (): void => {
    if (!running) return;
    void check().finally(() => {
      if (running) timer = deps.timers.setTimeout(tick, DISK_CHECK_INTERVAL_MS);
    });
  };
  return {
    check,
    start() {
      if (running) return;
      running = true;
      timer = deps.timers.setTimeout(tick, DISK_CHECK_INTERVAL_MS);
    },
    stop() {
      running = false;
      if (timer !== undefined) deps.timers.clearTimeout(timer);
    },
  };
}
