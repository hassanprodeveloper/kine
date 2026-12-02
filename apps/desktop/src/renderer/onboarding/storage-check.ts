// Storage facts shared by the Storage and Ready steps (S15-T03, DL-95, O2): byte format, writable gate, low-space rule.

/** 13 §2 step 5: warn when free space is below 50 GB (decimal GB, as disk vendors and OS dialogs count). */
export const WARN_FREE_BYTES = 50 * 1_000_000_000;
export const LOW_SPACE_WARNING = 'Less than 50 GB is free here. Video files are large; consider a folder on a bigger drive.';

/** What `storage.freeSpace` measured (S6-T08). */
export interface DriveInfo {
  path: string;
  freeBytes: number;
  totalBytes: number;
  writable: boolean;
}

export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
  let v = bytes;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  return `${i === 0 || v >= 100 ? Math.round(v) : v.toFixed(1)} ${units[i]}`;
}

/** Continue / Open Kine need a writable folder; an unmeasured one waits (O2, Q31). */
export const storageReady = (drive: DriveInfo | null): boolean => drive !== null && drive.writable;

/** Writable but under 50 GB free. */
export const isLowSpace = (drive: DriveInfo | null): boolean => drive !== null && drive.writable && drive.freeBytes < WARN_FREE_BYTES;
