// Scanner service (18 §6 "Scan"): runs the registered sources, keeps the index in step, coalesces and caches.
import type { AppDb } from '../../app/db';
import type { SkillSource } from '../sources/types.js';
import { counts, syncIndex, type Counts } from './index.js';

export const SKILL_SCAN_TTL_MS = 60_000;

export interface SourceStatus {
  id: string;
  displayName: string;
  status: 'ok' | 'not_available';
}

export interface ScanResult {
  counts: Counts;
  sources: SourceStatus[];
}

export interface ScannerDeps {
  db: Pick<AppDb, 'sqlite'>;
  sources: () => SkillSource[];
  now: () => number;
  /** Called around a scan that really runs (`skill.index.updated`). */
  onScanning?: (scanning: boolean, counts: Counts) => void;
}

export interface SkillScanner {
  /** `ran` is false for a cached result and for a caller that joined a scan already in flight. */
  scan(opts: { refresh?: boolean }): Promise<ScanResult & { ran: boolean }>;
  /** Availability from the last scan; `[]` before the first one. */
  sources(): SourceStatus[];
}

export function createSkillScanner(deps: ScannerDeps): SkillScanner {
  let statuses: SourceStatus[] = [];
  let finishedAt: number | null = null;
  let inflight: Promise<ScanResult> | null = null;

  async function run(): Promise<ScanResult> {
    deps.onScanning?.(true, counts(deps.db));
    const next: SourceStatus[] = [];
    try {
      for (const s of deps.sources()) {
        let status: SourceStatus['status'] = 'not_available';
        try {
          const r = await s.scan();
          if (r.status === 'ok') {
            syncIndex(deps.db, s.id, r.skills, deps.now());
            status = 'ok';
          }
        } catch {
          // a refusal is "not available" (spec 18 §6); the rows stay
        }
        next.push({ id: s.id, displayName: s.displayName, status });
      }
      statuses = next;
      finishedAt = deps.now();
      return { counts: counts(deps.db), sources: statuses };
    } finally {
      deps.onScanning?.(false, counts(deps.db));
    }
  }

  return {
    sources: () => statuses,
    async scan({ refresh }) {
      if (inflight !== null) return { ...(await inflight), ran: false };
      if (refresh !== true && finishedAt !== null && deps.now() - finishedAt < SKILL_SCAN_TTL_MS) {
        return { counts: counts(deps.db), sources: statuses, ran: false };
      }
      const p = run();
      inflight = p;
      try {
        return { ...(await p), ran: true };
      } finally {
        inflight = null;
      }
    },
  };
}
