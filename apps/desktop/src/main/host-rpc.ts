// Main side of the host RPC (Q-1-28, Q-1-29, 01 §1): serves engine -> main requests (secrets, shell,
// dialog) and can call engine-registered methods (`media.resolve`). Every message and every params
// object is zod-validated; error replies never echo params (they may hold a key).
import path from 'node:path';
import {
  engineRpcMethods,
  HostRpcMessageSchema,
  mainRpcMethods,
  type EngineRpcMethods,
  type ErrorCode,
  type KineError,
  type MainRpcMethods,
  type NotificationRaised,
} from '@kine/schema';

interface SchemaLike {
  safeParse(v: unknown): { success: true; data: unknown } | { success: false };
}
type Parsed<S> = S extends { parse(v: unknown): infer O } ? O : never;
import { openExternalChecked } from './external-links';
import { createFreesound, FreesoundError, type Freesound } from './freesound';
import { SecretVaultError, type SecretVault } from './secret-vault';

export interface HostRpcChannel {
  post(m: unknown): void;
  onMessage(cb: (m: unknown) => void): () => void;
}

export interface HostRpcDeps {
  vault: Pick<SecretVault, 'encrypt' | 'decrypt'>;
  shell: {
    trashItem(absPath: string): Promise<void>;
    showItemInFolder(absPath: string): void;
    openExternal(url: string): Promise<void>;
  };
  openDirectory(): Promise<string | null>;
  /** DL-101 (2): export folder picker starting at `defaultPath` (null = the OS videos folder); null when cancelled. */
  chooseExportFolder(defaultPath: string | null): Promise<string | null>;
  /** Native file picker (Q-2-65); null when the user cancels. */
  openFile(filters: { name: string; extensions: string[] }[]): Promise<string | null>;
  /** V14-T08: show an OS notification (background-only is decided inside). */
  notify(e: NotificationRaised): void;
  /** V15-T05: running-attempt count from the engine (tray keep-alive). */
  jobsInFlight(count: number): void;
  /** E4-T03a: kills the render-path ffmpeg of an export and rejects its writes; a no-op until the render sink exists (E4-T03b). */
  abortRender?(exportId: string): void | Promise<void>;
  /** E5-T05a: Freesound transport, `fetch` unless a test injects one. */
  fetch?: typeof fetch;
  warn?(message: string): void;
  now?(): number;
  /** Timeout for main -> engine calls (default 30 s). */
  timeoutMs?: number;
}

type MainHandlers = {
  [M in keyof MainRpcMethods]: (
    params: Parsed<MainRpcMethods[M]['params']>,
  ) => Promise<Parsed<MainRpcMethods[M]['result']>>;
};

/** Rejection of a main -> engine call whose engine side answered with an error; carries its code only. */
export class HostRpcCallError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'HostRpcCallError';
  }
}

class RpcFailure extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

function requireAbsolute(p: string): void {
  if (!path.isAbsolute(p)) throw new RpcFailure('invalid_request', 'path must be absolute');
  if (p.split(/[\\/]+/).includes('..')) throw new RpcFailure('invalid_request', 'path must not contain ..');
}

/** DL-101 (1): the dialog's start folder: the remembered one, else `app.getPath('videos')`, else the films root when that throws. */
export function exportDialogDefault(remembered: string | null, app: { getPath(name: 'videos'): string }, filmsRoot: string): string {
  if (remembered !== null && path.isAbsolute(remembered)) return remembered;
  try {
    return app.getPath('videos');
  } catch {
    return filmsRoot;
  }
}

/** DL-101 (1): the OS Videos folder passed to the engine in the init paths; null when it is unknown or not absolute. */
export function videosFolder(app: { getPath(name: 'videos'): string }): string | null {
  try {
    const v = app.getPath('videos');
    return path.isAbsolute(v) ? v : null;
  } catch {
    return null;
  }
}

/** DL-101 (2): builds the dep behind `dialog.chooseExportFolder` with injected Electron parts; cancel or no pick is null. */
export function createExportFolderChooser(opts: {
  dialog: { showOpenDialog(win: unknown, o: Record<string, unknown>): Promise<{ canceled: boolean; filePaths: string[] }> };
  app: { getPath(name: 'videos'): string };
  filmsRoot: string;
  getWindow(): unknown;
}): (defaultPath: string | null) => Promise<string | null> {
  return async (defaultPath) => {
    const o = {
      defaultPath: exportDialogDefault(defaultPath, opts.app, opts.filmsRoot),
      properties: ['openDirectory', 'createDirectory'],
    };
    const r = await opts.dialog.showOpenDialog(opts.getWindow(), o);
    const picked = r.canceled ? null : (r.filePaths[0] ?? null);
    return picked !== null && path.isAbsolute(picked) ? picked : null;
  };
}

export function createMainHandlers(deps: HostRpcDeps): MainHandlers {
  let freesound: Freesound | undefined;
  /** Freesound failures carry fixed, key-free messages; they travel as `RpcFailure`. */
  const fs = async <T>(run: (f: Freesound) => Promise<T>): Promise<T> => {
    freesound ??= createFreesound({
      fetch: deps.fetch ?? globalThis.fetch,
      decrypt: async (c) => (await deps.vault.decrypt(c)).plaintext,
      ...(deps.warn !== undefined ? { warn: deps.warn } : {}),
    });
    try {
      return await run(freesound);
    } catch (e) {
      if (e instanceof FreesoundError) throw new RpcFailure(e.code, e.message);
      throw e;
    }
  };
  return {
    'freesound.search': (p) => fs((f) => f.search(p)),
    'freesound.download': async (p) => {
      requireAbsolute(p.destAbs);
      return fs((f) => f.download(p));
    },
    'secrets.encrypt': ({ plaintext }) => deps.vault.encrypt(plaintext),
    'secrets.decrypt': ({ ciphertextB64 }) => deps.vault.decrypt(ciphertextB64),
    'shell.trashItem': async ({ absPath }) => {
      requireAbsolute(absPath);
      await deps.shell.trashItem(absPath);
      return null;
    },
    'shell.showItemInFolder': async ({ absPath }) => {
      requireAbsolute(absPath);
      deps.shell.showItemInFolder(absPath);
      return null;
    },
    'shell.revealPath': async ({ path: p }) => {
      requireAbsolute(p);
      deps.shell.showItemInFolder(p);
      return null;
    },
    'shell.openExternal': async ({ url }) => {
      const opened = await openExternalChecked(url, {
        openExternal: (u) => deps.shell.openExternal(u),
        ...(deps.warn !== undefined ? { warn: deps.warn } : {}),
      });
      if (!opened) throw new RpcFailure('permission_denied', 'url is not on the external link allow-list');
      return null;
    },
    notify: async (e) => {
      deps.notify(e);
      return null;
    },
    'jobs.inFlight': async ({ count }) => {
      deps.jobsInFlight(count);
      return null;
    },
    'export.abortRender': async ({ exportId }) => {
      await deps.abortRender?.(exportId);
      return null;
    },
    'dialog.openDirectory': async () => ({ path: await deps.openDirectory() }),
    'dialog.chooseExportFolder': async ({ defaultPath }) => ({ path: await deps.chooseExportFolder(defaultPath) }),
    'dialog.openFile': async ({ filters }) => ({ path: await deps.openFile(filters) }),
  };
}

export class HostRpcServer {
  private readonly handlers: MainHandlers;
  private readonly now: () => number;
  private readonly timeoutMs: number;
  private readonly pending = new Map<string, { resolve(v: unknown): void; reject(e: unknown): void; timer: ReturnType<typeof setTimeout> }>();
  private seq = 0;
  private off: (() => void) | null = null;

  constructor(
    private readonly channel: HostRpcChannel,
    deps: HostRpcDeps,
  ) {
    this.handlers = createMainHandlers(deps);
    this.now = deps.now ?? Date.now;
    this.timeoutMs = deps.timeoutMs ?? 30_000;
  }

  start(): void {
    this.off ??= this.channel.onMessage((raw) => this.onMessage(raw));
  }

  stop(): void {
    this.off?.();
    this.off = null;
    this.rejectPending('host rpc stopped');
  }

  /** The engine exited: its in-flight main -> engine calls will never be answered. */
  engineDown(): void {
    this.rejectPending('engine exited');
  }

  private rejectPending(reason: string): void {
    for (const [id, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  /** main -> engine call (`media.resolve`, Q-1-29). */
  call<M extends keyof EngineRpcMethods>(
    method: M,
    params: Parsed<EngineRpcMethods[M]['params']>,
  ): Promise<Parsed<EngineRpcMethods[M]['result']>> {
    const spec = engineRpcMethods[method] as { params: SchemaLike; result: SchemaLike };
    const p = spec.params.safeParse(params);
    if (!p.success) return Promise.reject(new Error(`invalid params for ${method}`));
    const id = `m${++this.seq}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, this.timeoutMs);
      this.pending.set(id, {
        timer,
        reject,
        resolve: (data) => {
          const r = spec.result.safeParse(data);
          if (r.success) resolve(r.data);
          else reject(new Error(`invalid result from ${method}`));
        },
      });
      this.channel.post({ kind: 'rpc', id, method, params: p.data });
    }) as never;
  }

  private error(code: ErrorCode, message: string): KineError {
    return { code, message, retryable: false, at: this.now() };
  }

  private onMessage(raw: unknown): void {
    const parsed = HostRpcMessageSchema.safeParse(raw);
    if (!parsed.success) return; // zod-invalid: dropped, nothing echoed
    const msg = parsed.data;
    if (msg.kind === 'rpc.result') {
      const p = this.pending.get(msg.id);
      if (p === undefined) return;
      this.pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.ok) p.resolve(msg.data);
      else p.reject(new HostRpcCallError(msg.error.code, msg.error.message));
      return;
    }
    const reply = (r: { ok: true; data: unknown } | { ok: false; error: KineError }): void =>
      this.channel.post({ kind: 'rpc.result', id: msg.id, ...r });
    const fail = (code: ErrorCode, message: string): void => reply({ ok: false, error: this.error(code, message) });

    if (!Object.hasOwn(mainRpcMethods, msg.method)) return fail('invalid_request', `unknown method ${msg.method}`);
    const method = msg.method as keyof MainRpcMethods;
    const spec = mainRpcMethods[method] as { params: SchemaLike; result: SchemaLike };
    const params = spec.params.safeParse(msg.params);
    if (!params.success) return fail('invalid_request', `invalid params for ${method}`);
    const handler = this.handlers[method] as (p: unknown) => Promise<unknown>;
    void handler(params.data).then(
      (data) => {
        const r = spec.result.safeParse(data);
        if (r.success) reply({ ok: true, data: r.data });
        else fail('internal', `invalid result from ${method}`);
      },
      (e: unknown) => {
        // Only our own fixed messages are forwarded; anything else is an opaque internal error.
        if (e instanceof RpcFailure) fail(e.code, e.message);
        else if (e instanceof SecretVaultError) fail('internal', e.message);
        else fail('internal', `${method} failed`);
      },
    );
  }
}
