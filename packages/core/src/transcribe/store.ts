// Transcription model store (E8-T01b, DL-134 (8), A-E8-2; 10 §4, 12 §7/§8).
// Network is touched only inside `download()`, which the `transcribe.downloadModel` command calls after the user confirmed the size dialog.
// URLs stay in memory: they never reach logs, events or errors (as in storage/download.ts).
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { request as undiciRequest } from 'undici';
import { kineError, KineErrorException } from '../errors';
import { READ_TIMEOUT_MS } from '../providers/http';
import { isAllowedModelHost, TRANSCRIBE_MODELS, type ModelFile, type ModelManifestEntry } from './models';

export const PROGRESS_INTERVAL_MS = 500; // same cadence as storage/download.ts (07 §4)
const MAX_REDIRECTS = 5;
const CHECK_FAILED = 'Model file check failed';

export type ModelState = 'absent' | 'downloading' | 'ready' | 'failed';

export interface ModelResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: AsyncIterable<Uint8Array>;
}
/** Injected for tests. The real one never follows redirects itself and sends no credentials. */
export type ModelRequest = (url: string, opts: { signal: AbortSignal }) => Promise<ModelResponse>;

export interface ModelStoreEvent {
  modelId: string;
  state: ModelState;
  receivedBytes: number;
  totalBytes: number;
  error?: string;
}

export interface ModelInfo {
  id: string;
  name: string;
  description: string;
  totalBytes: number;
  state: ModelState;
  receivedBytes: number;
  error?: string;
}

export interface ModelStoreDeps {
  userData: string;
  request?: ModelRequest;
  models?: readonly ModelManifestEntry[];
  emit(e: ModelStoreEvent): void;
  /** Receives fixed, URL-free lines only. */
  log?(line: string): void;
  now?(): number;
  progressIntervalMs?: number;
}

export const defaultModelRequest: ModelRequest = async (url, { signal }) => {
  const res = await undiciRequest(url, { method: 'GET', signal, headersTimeout: READ_TIMEOUT_MS, bodyTimeout: READ_TIMEOUT_MS });
  return { statusCode: res.statusCode, headers: res.headers, body: res.body };
};

const header = (r: ModelResponse, name: string): string | undefined => {
  const v = r.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

function fsyncDir(dir: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(dir, 'r');
    fsyncSync(fd);
  } catch {
    // directory fsync is unsupported on some platforms (Windows); the rename is already done
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

class Cancelled extends Error {}

interface Job {
  id: string;
  received: number;
  controller: AbortController;
  done: Promise<void>;
}

export function createModelStore(deps: ModelStoreDeps) {
  const models = deps.models ?? TRANSCRIBE_MODELS;
  const request = deps.request ?? defaultModelRequest;
  const now = deps.now ?? Date.now;
  const interval = deps.progressIntervalMs ?? PROGRESS_INTERVAL_MS;
  const log = deps.log ?? ((): void => {});
  const base = resolve(deps.userData, 'models', 'transcribe');

  const failed = new Map<string, string>();
  let active = undefined as Job | undefined;

  const find = (id: string): ModelManifestEntry => {
    const m = models.find((x) => x.id === id);
    if (!m) throw kineError('invalid_request', 'Unknown transcription model');
    return m;
  };
  const modelDir = (m: ModelManifestEntry): string => join(base, m.id, m.revision);
  const filePath = (m: ModelManifestEntry, f: ModelFile): string => {
    const p = resolve(modelDir(m), f.path);
    if (!p.startsWith(modelDir(m) + sep)) throw kineError('invalid_request', 'Invalid model file path');
    return p;
  };
  const isReady = (m: ModelManifestEntry): boolean =>
    m.files.every((f) => {
      try {
        return statSync(filePath(m, f)).size === f.bytes;
      } catch {
        return false;
      }
    });
  const stateOf = (m: ModelManifestEntry): ModelState =>
    active?.id === m.id ? 'downloading' : isReady(m) ? 'ready' : failed.has(m.id) ? 'failed' : 'absent';

  const info = (m: ModelManifestEntry): ModelInfo => {
    const state = stateOf(m);
    const error = failed.get(m.id);
    return {
      id: m.id,
      name: m.name,
      description: m.description,
      totalBytes: m.totalBytes,
      state,
      receivedBytes: state === 'ready' ? m.totalBytes : state === 'downloading' ? (active?.received ?? 0) : 0,
      ...(state === 'failed' && error !== undefined ? { error } : {}),
    };
  };

  const emitState = (m: ModelManifestEntry, state: ModelState, received: number, error?: string): void =>
    deps.emit({ modelId: m.id, state, receivedBytes: received, totalBytes: m.totalBytes, ...(error !== undefined ? { error } : {}) });

  /** First hop to huggingface.co, then manual redirects to https hosts on the allowlist only. */
  async function fetchFile(m: ModelManifestEntry, f: ModelFile, signal: AbortSignal): Promise<ModelResponse> {
    let url = `https://huggingface.co/${m.repo}/resolve/${m.revision}/${f.path}`;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      let res: ModelResponse;
      try {
        res = await request(url, { signal });
      } catch {
        if (signal.aborted) throw new Cancelled();
        throw kineError('network_unreachable', 'No connection', { retryable: true });
      }
      if (res.statusCode >= 300 && res.statusCode < 400) {
        const loc = header(res, 'location');
        for await (const _ of res.body) void _; // drain
        if (loc === undefined) throw kineError('provider_error', `Model download failed (${res.statusCode})`);
        let next: URL;
        try {
          next = new URL(loc, url);
        } catch {
          throw kineError('provider_error', 'Model download refused a redirect');
        }
        if (next.protocol !== 'https:' || !isAllowedModelHost(next.hostname)) {
          throw kineError('provider_error', 'Model download refused a redirect');
        }
        url = next.href;
        continue;
      }
      if (res.statusCode !== 200) {
        for await (const _ of res.body) void _;
        throw kineError('provider_error', `Model download failed (${res.statusCode})`);
      }
      return res;
    }
    throw kineError('provider_error', 'Model download refused a redirect');
  }

  async function downloadFile(m: ModelManifestEntry, f: ModelFile, job: Job, lastEmit: { at: number }): Promise<void> {
    const dest = filePath(m, f);
    const part = `${dest}.part`;
    mkdirSync(dirname(dest), { recursive: true });
    const res = await fetchFile(m, f, job.controller.signal);
    const hash = createHash('sha256');
    let size = 0;
    const fh = await open(part, 'w');
    try {
      for await (const chunk of res.body) {
        if (job.controller.signal.aborted) throw new Cancelled();
        size += chunk.length;
        if (size > f.bytes) throw kineError('provider_error', CHECK_FAILED);
        hash.update(chunk);
        await fh.write(chunk);
        job.received += chunk.length;
        const t = now();
        if (t - lastEmit.at >= interval) {
          lastEmit.at = t;
          emitState(m, 'downloading', job.received);
        }
      }
      if (job.controller.signal.aborted) throw new Cancelled();
      await fh.sync();
    } finally {
      await fh.close();
    }
    if (size !== f.bytes || (f.sha256 !== undefined && hash.digest('hex') !== f.sha256)) {
      throw kineError('provider_error', CHECK_FAILED);
    }
  }

  async function run(m: ModelManifestEntry, job: Job): Promise<void> {
    const lastEmit = { at: now() };
    const parts: string[] = [];
    try {
      const missing = m.files.filter((f) => {
        try {
          return statSync(filePath(m, f)).size !== f.bytes;
        } catch {
          return true;
        }
      });
      job.received = m.totalBytes - missing.reduce((n, f) => n + f.bytes, 0);
      for (const f of missing) {
        parts.push(`${filePath(m, f)}.part`);
        await downloadFile(m, f, job, lastEmit);
      }
      for (const f of missing) renameSync(`${filePath(m, f)}.part`, filePath(m, f));
      fsyncDir(modelDir(m));
      for (const f of missing) fsyncDir(dirname(filePath(m, f)));
      active = undefined;
      emitState(m, 'ready', m.totalBytes);
      log(`transcribe model ready: ${m.id}`);
    } catch (e) {
      for (const p of parts) rmSync(p, { force: true });
      active = undefined;
      if (e instanceof Cancelled || job.controller.signal.aborted) {
        emitState(m, 'absent', 0);
        log(`transcribe model download cancelled: ${m.id}`);
        return;
      }
      const message = e instanceof KineErrorException ? e.kine.message : CHECK_FAILED;
      failed.set(m.id, message);
      emitState(m, 'failed', job.received, message);
      log(`transcribe model download failed: ${m.id}`);
    }
  }

  return {
    list(): ModelInfo[] {
      return models.map(info);
    },
    async download(id: string): Promise<{ state: ModelState }> {
      const m = find(id);
      if (active !== undefined) {
        if (active.id === id) return { state: 'downloading' };
        throw kineError('invalid_request', 'busy: another model is downloading');
      }
      if (isReady(m)) return { state: 'ready' };
      failed.delete(id);
      const controller = new AbortController();
      const job: Job = { id, received: 0, controller, done: Promise.resolve() };
      active = job;
      emitState(m, 'downloading', 0);
      job.done = run(m, job);
      return { state: 'downloading' };
    },
    cancel(id: string): { cancelled: boolean } {
      find(id);
      if (active?.id !== id) return { cancelled: false };
      active.controller.abort();
      return { cancelled: true };
    },
    remove(id: string): { removed: boolean } {
      const m = find(id);
      if (active?.id === id) throw kineError('invalid_request', 'busy: the model is downloading');
      const dir = join(base, m.id);
      const had = existsSync(dir);
      rmSync(dir, { recursive: true, force: true });
      failed.delete(id);
      return { removed: had };
    },
    /** Resolves when the running download (if any) has finished; for tests and shutdown. */
    async idle(): Promise<void> {
      while (active) await active.done;
    },
    /** Aborts a running download and waits for its cleanup (engine stop). */
    async stop(): Promise<void> {
      active?.controller.abort();
      await this.idle();
    },
  };
}

export type ModelStore = ReturnType<typeof createModelStore>;
