// Rotating file sink for the diagnostics service (spec 12 §5): <dir>/engine.log, 10 files x 10 MB.
import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { LogSink } from './diagnostics.module';

export interface FileSinkOptions {
  maxBytes?: number;
  files?: number;
  /** Called once, on the first write error (the caller counts it). */
  onError?: () => void;
}

export function createFileSink(dir: string, opts: FileSinkOptions = {}): LogSink {
  const maxBytes = opts.maxBytes ?? 10 * 1024 * 1024;
  const files = Math.max(1, opts.files ?? 10);
  const file = join(dir, 'engine.log');
  let reported = false;

  const rotate = (): void => {
    rmSync(`${file}.${files - 1}`, { force: true });
    for (let i = files - 2; i >= 1; i--) {
      try {
        renameSync(`${file}.${i}`, `${file}.${i + 1}`);
      } catch {
        // a gap in the numbering is fine
      }
    }
    if (files > 1) renameSync(file, `${file}.1`);
    else rmSync(file, { force: true });
  };

  return (_level, line) => {
    try {
      mkdirSync(dir, { recursive: true });
      const text = `${line}\n`;
      let size = 0;
      try {
        size = statSync(file).size;
      } catch {
        size = 0;
      }
      if (size > 0 && size + Buffer.byteLength(text) > maxBytes) rotate();
      appendFileSync(file, text, 'utf8');
    } catch {
      if (!reported) {
        reported = true;
        try {
          opts.onError?.();
        } catch {
          // logging never breaks the engine
        }
      }
    }
  };
}
