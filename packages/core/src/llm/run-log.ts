// Run log (08 §11): `context/runs/<runId>/{system.md, prompt.md, events.ndjson, output.json, stderr.txt}`.
// Every file is written atomically (10 §4) and scrubbed (12); stderr is cut at 64 KB. Logging is diagnostics:
// a failed write never fails the run.
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { writeTextAtomic } from '../storage/atomic';
import { redactSecrets } from '../providers/http';

export const STDERR_MAX_BYTES = 64 * 1024;
/** Kine's own bound on the buffered stream log (08 §11 sets none for events.ndjson). */
export const EVENTS_MAX_BYTES = 8 * 1024 * 1024;

export const runLogDir = (runId: string): string => `context/runs/${runId}`;
export const runPidRelPath = (runId: string): string => `${runLogDir(runId)}/pid`;
export const runOutputRelPath = (runId: string): string => `${runLogDir(runId)}/output.json`;

const scrub = (text: string): string => redactSecrets(text, []);

export class RunLog {
  private readonly events: string[] = [];
  private eventBytes = 0;
  private eventsTruncated = false;
  private stderrText = '';
  private stderrBytes = 0;

  constructor(
    private readonly root: string,
    readonly runId: string,
  ) {}

  private write(name: string, text: string): boolean {
    try {
      writeTextAtomic(this.root, `${runLogDir(this.runId)}/${name}`, scrub(text));
      return true;
    } catch {
      return false;
    }
  }

  writeInputs(system: string, prompt: string): void {
    this.write('system.md', system);
    this.write('prompt.md', prompt);
  }

  /** Records the child pid (Q-1-103); removed by `close()` once the run ended normally. */
  pid(pid: number): void {
    this.write('pid', String(pid));
  }

  event(e: unknown): void {
    if (this.eventsTruncated) return;
    const line = JSON.stringify(e) ?? 'null';
    const size = Buffer.byteLength(line) + 1;
    if (this.eventBytes + size > EVENTS_MAX_BYTES) {
      this.eventsTruncated = true;
      this.events.push(JSON.stringify({ truncated: true }));
      return;
    }
    this.eventBytes += size;
    this.events.push(line);
  }

  /** Appends up to the 64 KB cap, cutting on a character boundary. */
  stderr(text: string): void {
    const room = STDERR_MAX_BYTES - this.stderrBytes;
    if (room <= 0 || text.length === 0) return;
    const buf = Buffer.from(text, 'utf8');
    let end = Math.min(buf.length, room);
    while (end > 0 && end < buf.length && (buf[end]! & 0xc0) === 0x80) end--; // never split a multibyte character
    this.stderrText += buf.subarray(0, end).toString('utf8');
    this.stderrBytes += end;
  }

  /** Returns the project-relative path when written, else undefined. */
  writeOutput(value: unknown): string | undefined {
    return this.write('output.json', `${JSON.stringify(value, null, 2) ?? 'null'}\n`) ? runOutputRelPath(this.runId) : undefined;
  }

  /** Flushes the buffered stream log and stderr. */
  close(): void {
    try {
      rmSync(join(this.root, runPidRelPath(this.runId)), { force: true });
    } catch {
      // diagnostics only
    }
    if (this.events.length > 0) this.write('events.ndjson', `${this.events.join('\n')}\n`);
    if (this.stderrText.length > 0) this.write('stderr.txt', this.stderrText);
  }
}
