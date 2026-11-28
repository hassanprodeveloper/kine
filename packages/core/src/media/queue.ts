// Bounded media job queue (07 §10): concurrency 2 (configurable 1-4), priority then FIFO,
// duplicate keys ignored while queued/running, groups (a project) cancellable on close.
export interface MediaJob {
  /** De-duplication key, e.g. `proxy:<assetId>`. */
  key: string;
  /** Lower runs first (default 5). */
  priority?: number;
  /** Cancellation group, e.g. the project id. */
  group?: string;
  run(signal: AbortSignal): Promise<void>;
}

export type AddResult = 'queued' | 'duplicate' | 'full';

export interface MediaQueueOptions {
  concurrency?: number;
  /** Queued (not running) jobs allowed. */
  maxQueued?: number;
  onError?(key: string, err: unknown): void;
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.trunc(n)));

interface Entry {
  job: MediaJob;
  seq: number;
  ac: AbortController;
}

export class MediaQueue {
  readonly concurrency: number;
  private readonly maxQueued: number;
  private readonly onError: (key: string, err: unknown) => void;
  private readonly waiting: Entry[] = [];
  private readonly running = new Map<string, Entry>();
  private seq = 0;
  private idleWaiters: (() => void)[] = [];

  constructor(o: MediaQueueOptions = {}) {
    this.concurrency = clamp(o.concurrency ?? 2, 1, 4);
    this.maxQueued = o.maxQueued ?? 500;
    this.onError = o.onError ?? (() => undefined);
  }

  add(job: MediaJob): AddResult {
    if (this.running.has(job.key) || this.waiting.some((w) => w.job.key === job.key)) return 'duplicate';
    if (this.waiting.length >= this.maxQueued) return 'full';
    this.waiting.push({ job, seq: this.seq++, ac: new AbortController() });
    this.waiting.sort((a, b) => (a.job.priority ?? 5) - (b.job.priority ?? 5) || a.seq - b.seq);
    this.pump();
    return 'queued';
  }

  /** Drops queued jobs of `group` and aborts the running ones. */
  cancelGroup(group: string): void {
    for (let i = this.waiting.length - 1; i >= 0; i--) if (this.waiting[i]!.job.group === group) this.waiting.splice(i, 1);
    for (const e of this.running.values()) if (e.job.group === group) e.ac.abort();
    this.settleIdle();
  }

  get size(): { running: number; queued: number } {
    return { running: this.running.size, queued: this.waiting.length };
  }

  /** Resolves when nothing is queued or running. */
  idle(): Promise<void> {
    if (this.running.size === 0 && this.waiting.length === 0) return Promise.resolve();
    return new Promise((r) => this.idleWaiters.push(r));
  }

  private pump(): void {
    while (this.running.size < this.concurrency && this.waiting.length > 0) {
      const e = this.waiting.shift()!;
      this.running.set(e.job.key, e);
      void Promise.resolve()
        .then(() => e.job.run(e.ac.signal))
        .catch((err: unknown) => this.onError(e.job.key, err))
        .finally(() => {
          this.running.delete(e.job.key);
          this.pump();
          this.settleIdle();
        });
    }
  }

  private settleIdle(): void {
    if (this.running.size === 0 && this.waiting.length === 0) for (const r of this.idleWaiters.splice(0)) r();
  }
}
