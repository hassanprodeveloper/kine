import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_WINDOW_SIZE,
  MIN_WINDOW_SIZE,
  type WindowStateFs,
  WindowStateSaver,
  loadWindowState,
  saveWindowState,
  windowStateFile,
} from './window-state';

const FILE = path.join('/data', 'window-state.json');
const DISPLAYS = [{ x: 0, y: 0, width: 1920, height: 1080 }];

function memFs(initial?: string): WindowStateFs & { files: Map<string, string> } {
  const files = new Map<string, string>();
  if (initial !== undefined) files.set(FILE, initial);
  return {
    files,
    readFile: (p) => {
      const v = files.get(p);
      if (v === undefined) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
      return v;
    },
    writeFile: (p, data) => {
      files.set(p, data);
    },
    rename: (from, to) => {
      const v = files.get(from);
      if (v === undefined) throw new Error('ENOENT');
      files.delete(from);
      files.set(to, v);
    },
  };
}

describe('windowStateFile', () => {
  it('is window-state.json in userData', () => {
    expect(windowStateFile('/data')).toBe(FILE);
  });
});

describe('loadWindowState', () => {
  it('falls back to the default size when the file is missing', () => {
    expect(loadWindowState(memFs(), FILE, DISPLAYS)).toEqual(DEFAULT_WINDOW_SIZE);
  });

  it('falls back to the default size when the file is corrupt', () => {
    expect(loadWindowState(memFs('{not json'), FILE, DISPLAYS)).toEqual(DEFAULT_WINDOW_SIZE);
    expect(loadWindowState(memFs('{"width":"big"}'), FILE, DISPLAYS)).toEqual(DEFAULT_WINDOW_SIZE);
    expect(loadWindowState(memFs('null'), FILE, DISPLAYS)).toEqual(DEFAULT_WINDOW_SIZE);
  });

  it('returns saved bounds that sit on a display', () => {
    const fs = memFs(JSON.stringify({ x: 100, y: 50, width: 1300, height: 820 }));
    expect(loadWindowState(fs, FILE, DISPLAYS)).toEqual({ x: 100, y: 50, width: 1300, height: 820 });
  });

  it('clamps a saved size to the minimum', () => {
    const fs = memFs(JSON.stringify({ x: 10, y: 10, width: 600, height: 400 }));
    expect(loadWindowState(fs, FILE, DISPLAYS)).toEqual({ x: 10, y: 10, ...MIN_WINDOW_SIZE });
  });

  it('drops the position when it is outside every display', () => {
    const fs = memFs(JSON.stringify({ x: 5000, y: 5000, width: 1300, height: 820 }));
    expect(loadWindowState(fs, FILE, DISPLAYS)).toEqual({ width: 1300, height: 820 });
  });

  it('keeps a position on a second display', () => {
    const displays = [...DISPLAYS, { x: 1920, y: 0, width: 2560, height: 1440 }];
    const fs = memFs(JSON.stringify({ x: 2000, y: 100, width: 1300, height: 820 }));
    expect(loadWindowState(fs, FILE, displays)).toEqual({ x: 2000, y: 100, width: 1300, height: 820 });
  });

  it('keeps only the size when the position is missing', () => {
    const fs = memFs(JSON.stringify({ width: 1400, height: 900 }));
    expect(loadWindowState(fs, FILE, DISPLAYS)).toEqual({ width: 1400, height: 900 });
  });
});

describe('saveWindowState', () => {
  it('writes the bounds through a temp file and round-trips', () => {
    const fs = memFs();
    saveWindowState(fs, FILE, { x: 100, y: 50, width: 1300, height: 820 });
    expect([...fs.files.keys()]).toEqual([FILE]);
    expect(loadWindowState(fs, FILE, DISPLAYS)).toEqual({ x: 100, y: 50, width: 1300, height: 820 });
  });

  it('never throws when the write fails', () => {
    const fs: WindowStateFs = {
      readFile: () => '',
      writeFile: () => {
        throw new Error('EACCES');
      },
      rename: () => undefined,
    };
    expect(() => saveWindowState(fs, FILE, { x: 0, y: 0, width: 1300, height: 820 })).not.toThrow();
  });
});

describe('WindowStateSaver', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces changes and saves once after 300 ms', () => {
    const fs = memFs();
    let bounds = { x: 0, y: 0, width: 1200, height: 750 };
    const saver = new WindowStateSaver(fs, FILE, () => bounds);
    saver.schedule();
    bounds = { x: 10, y: 20, width: 1300, height: 820 };
    vi.advanceTimersByTime(200);
    saver.schedule();
    vi.advanceTimersByTime(299);
    expect(fs.files.size).toBe(0);
    vi.advanceTimersByTime(1);
    expect(JSON.parse(fs.files.get(FILE)!)).toEqual(bounds);
  });

  it('flush saves now and cancels the pending save', () => {
    const fs = memFs();
    const writes: string[] = [];
    const spyFs: WindowStateFs = { ...fs, writeFile: (p, d) => (writes.push(d), fs.writeFile(p, d)) };
    const saver = new WindowStateSaver(spyFs, FILE, () => ({ x: 1, y: 2, width: 1300, height: 820 }));
    saver.schedule();
    saver.flush();
    expect(writes).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(writes).toHaveLength(1);
  });
});
