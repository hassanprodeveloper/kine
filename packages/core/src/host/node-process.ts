// Node implementation of the ProcessRunner port (01 §3; Q-1-62: the engine's runner).
// Arg array, `shell:false`; timeout -> SIGTERM, grace, SIGKILL; Windows tree kill via taskkill (08 §6).
import { spawn, spawnSync } from 'node:child_process';
import type { ProcessRunner, SpawnOptions, SpawnResult } from './ports';

export interface NodeProcessRunnerOptions {
  /** Grace between SIGTERM and SIGKILL (08 §6: 5 s). */
  killGraceMs?: number;
  platform?: NodeJS.Platform;
}

export class NodeProcessRunner implements ProcessRunner {
  private readonly killGraceMs: number;
  private readonly platform: NodeJS.Platform;

  constructor(opts: NodeProcessRunnerOptions = {}) {
    this.killGraceMs = opts.killGraceMs ?? 5000;
    this.platform = opts.platform ?? process.platform;
  }

  spawn(file: string, args: string[], opts: SpawnOptions): Promise<SpawnResult> {
    return new Promise<SpawnResult>((resolve, reject) => {
      // `opts.env`, when given, is the child's entire environment (callers compute it, DL-28).
      const child = spawn(file, args, {
        cwd: opts.cwd,
        env: opts.env ?? process.env,
        shell: false,
        windowsHide: true,
        windowsVerbatimArguments: opts.windowsVerbatimArguments,
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '';
      let stderr = '';
      let settled = false;
      let termTimer: NodeJS.Timeout | undefined;
      let killTimer: NodeJS.Timeout | undefined;

      const kill = (sig: NodeJS.Signals): void => {
        if (this.platform === 'win32' && child.pid !== undefined) {
          spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
        } else {
          child.kill(sig);
        }
      };
      const terminate = (): void => {
        if (settled || child.exitCode !== null || child.signalCode !== null) return;
        kill('SIGTERM');
        killTimer ??= setTimeout(() => kill('SIGKILL'), this.killGraceMs);
      };
      const cleanup = (): void => {
        clearTimeout(termTimer);
        clearTimeout(killTimer);
        opts.signal?.removeEventListener('abort', terminate);
      };

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (c: string) => {
        stdout += c;
        opts.onStdout?.(c);
      });
      child.stderr.on('data', (c: string) => {
        stderr += c;
        opts.onStderr?.(c);
      });
      if (child.pid !== undefined && opts.onSpawn) {
        try {
          opts.onSpawn(child.pid);
        } catch {
          // a failing hook (e.g. priority change denied) must not fail the spawn
        }
      }
      child.stdin.on('error', () => undefined); // child may exit before reading stdin
      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      });
      child.on('close', (code, signal) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ code, signal, stdout, stderr, pid: child.pid });
      });

      if (opts.timeoutMs !== undefined) termTimer = setTimeout(terminate, opts.timeoutMs);
      if (opts.signal) {
        if (opts.signal.aborted) terminate();
        else opts.signal.addEventListener('abort', terminate, { once: true });
      }
      child.stdin.end(opts.stdin);
    });
  }
}
