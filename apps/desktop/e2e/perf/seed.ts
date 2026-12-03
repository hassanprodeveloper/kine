// Shared helpers for the perf specs (14 §8): run the seed generator and drive the app through `window.kine`.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Page } from 'playwright';
import { testUlid, type ResultEnvelope } from '../helpers/kine-page';

export const REPO_ROOT = path.resolve(import.meta.dirname, '..', '..', '..', '..');

export interface Seeded {
  projectId: string;
  root: string;
  seed: number;
  dumpSha256: string;
}

/** `node tooling/seed/generate.ts <outDir> --seed <n>`; its last stdout line is the JSON summary. */
export function runSeed(outDir: string, seed: number): Seeded {
  const r = spawnSync(process.execPath, [path.join(REPO_ROOT, 'tooling', 'seed', 'generate.ts'), outDir, '--seed', String(seed)], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`seed generator failed (${r.status}): ${r.stderr}`);
  return JSON.parse(r.stdout.trim().split('\n').at(-1)!) as Seeded;
}

// No @types/better-sqlite3 in this package: a minimal local shape for the registry insert.
interface Db {
  pragma(s: string): unknown;
  prepare(sql: string): { run(...a: unknown[]): unknown };
  close(): void;
}
const Database = createRequire(import.meta.url)('better-sqlite3') as new (file: string) => Db;

/** Registers a generated project folder in app.db (what `project.create` does for its own folder). */
export function registerProject(appDbFile: string, seeded: Seeded, name: string): void {
  const db = new Database(appDbFile);
  db.pragma('busy_timeout = 5000'); // the engine holds app.db open
  db.prepare('INSERT INTO projects (id, name, abs_path, missing) VALUES (?, ?, ?, 0)').run(seeded.projectId, name, seeded.root);
  db.close();
}

/** Posts a command or query through `window.kine` and resolves with its result envelope. */
export async function call(page: Page, kind: 'command' | 'query', type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, kind, type, payload, stream }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 20_000);
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            clearTimeout(timer);
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind, id, clientId: 'local-desktop', stream, type, payload, ...(kind === 'command' ? { sentAt: Date.now() } : {}) });
      }),
    { id, kind, type, payload, stream },
  );
}

export function p95(values: number[]): number {
  if (values.length === 0) return NaN;
  const s = [...values].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!;
}
