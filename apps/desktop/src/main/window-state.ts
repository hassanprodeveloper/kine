import path from 'node:path';

// Behavior G8 (design handoff behavior-and-motion.md, electron-implementation.md): the window is at
// least 1100 by 700 and its size and position are remembered in `<userData>/window-state.json`.
export const MIN_WINDOW_SIZE = { width: 1100, height: 700 } as const;
export const DEFAULT_WINDOW_SIZE = { width: 1280, height: 800 } as const;
export const SAVE_DEBOUNCE_MS = 300;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Initial window bounds; no x/y lets the OS place the window. */
export interface InitialBounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
}

export interface WindowStateFs {
  readFile(p: string): string;
  writeFile(p: string, data: string): void;
  rename(from: string, to: string): void;
}

export function windowStateFile(userDataDir: string): string {
  return path.join(userDataDir, 'window-state.json');
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function onSomeDisplay(x: number, y: number, displays: readonly Rect[]): boolean {
  return displays.some((d) => x >= d.x && x < d.x + d.width && y >= d.y && y < d.y + d.height);
}

/** Saved bounds clamped to the minimum; a missing or corrupt file gives the default size. */
export function loadWindowState(fs: WindowStateFs, file: string, displays: readonly Rect[]): InitialBounds {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFile(file));
  } catch {
    return { ...DEFAULT_WINDOW_SIZE };
  }
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_WINDOW_SIZE };
  const { x, y, width, height } = raw as Record<string, unknown>;
  if (!isNum(width) || !isNum(height)) return { ...DEFAULT_WINDOW_SIZE };
  const size = {
    width: Math.max(Math.round(width), MIN_WINDOW_SIZE.width),
    height: Math.max(Math.round(height), MIN_WINDOW_SIZE.height),
  };
  if (!isNum(x) || !isNum(y) || !onSomeDisplay(x, y, displays)) return size;
  return { x: Math.round(x), y: Math.round(y), ...size };
}

/** Writes through a temp file so a crash mid-write never leaves a half file. Never throws. */
export function saveWindowState(fs: WindowStateFs, file: string, bounds: Rect): void {
  const { x, y, width, height } = bounds;
  const tmp = `${file}.tmp`;
  try {
    fs.writeFile(tmp, JSON.stringify({ x, y, width, height }));
    fs.rename(tmp, file);
  } catch {
    // Remembering the window is best effort; the next launch falls back to the default.
  }
}

/** Debounced saver: `schedule()` on resize/move, `flush()` on close. */
export class WindowStateSaver {
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly fs: WindowStateFs,
    private readonly file: string,
    private readonly getBounds: () => Rect,
    private readonly delayMs: number = SAVE_DEBOUNCE_MS,
  ) {}

  schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      saveWindowState(this.fs, this.file, this.getBounds());
    }, this.delayMs);
  }

  flush(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    saveWindowState(this.fs, this.file, this.getBounds());
  }
}
