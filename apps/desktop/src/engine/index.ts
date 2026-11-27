// utilityProcess entry (DL-12): receives Paths from main, then the MessagePort(s) main brokers,
// and runs @kine/core. No electron imports at runtime (core stays headless; this is the host adapter).
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createEngine } from '@kine/core';
import { createPortTransport, type EnginePort } from './transport';

interface InitMessage {
  type: 'init';
  packaged: boolean;
  paths: { userData: string; projectsRoot: string; resources: string; temp: string; migrations: string };
}

interface ParentMessage {
  data: unknown;
  ports: EnginePort[];
}

const parentPort = process.parentPort;
const transport = createPortTransport();

let started = false;

/** Q-1-2: unpackaged builds load the Electron-ABI binding built by scripts/build-native.mjs; packaged builds pass none. */
function nativeBinding(packaged: boolean): string | undefined {
  if (packaged) return undefined;
  // The engine bundle is out/main/chunks/<file>.js; the binding lives at out/native/….
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '../../native/node_modules/better-sqlite3/build/Release/better_sqlite3.node');
}

function start(init: InitMessage): void {
  if (started) return;
  started = true;
  const devFlags = (process.env['KINE_DEV_FLAGS'] ?? '')
    .split(',')
    .map((f) => f.trim())
    .filter((f) => f !== '');
  const binding = nativeBinding(init.packaged);
  void createEngine({
    paths: init.paths,
    host: {
      process: {
        spawn: (file, args, opts) =>
          new Promise((resolve, reject) => {
            const child = spawn(file, args, {
              ...(opts.cwd !== undefined ? { cwd: opts.cwd } : {}),
              ...(opts.env !== undefined ? { env: opts.env } : {}),
              ...(opts.signal !== undefined ? { signal: opts.signal } : {}),
              ...(opts.timeoutMs !== undefined ? { timeout: opts.timeoutMs } : {}),
            });
            let stdout = '';
            let stderr = '';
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
            child.on('error', reject);
            child.on('close', (code, signal) =>
              resolve({ code, signal, stdout, stderr, ...(child.pid !== undefined ? { pid: child.pid } : {}) }),
            );
            if (opts.stdin !== undefined) child.stdin.end(opts.stdin);
            else child.stdin.end();
          }),
      },
      clock: { now: () => Date.now() },
      timers: {
        setTimeout: (cb, ms) => setTimeout(cb, ms),
        clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout),
      },
      transport,
    },
    boot: { devFlags, testMode: __KINE_TEST_MODE__, ...(binding !== undefined ? { nativeBinding: binding } : {}) },
  }).catch((e: unknown) => {
    // Fatal at boot: exit non-zero so the supervisor's restart policy applies.
    process.stderr.write(`engine failed to start: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}\n`);
    process.exit(1);
  });
}

parentPort.on('message', (e: ParentMessage) => {
  const d = e.data as { type?: string } | null;
  if (d?.type === 'init') start(d as InitMessage);
  else if (d?.type === 'port' && e.ports[0] !== undefined) transport.attach(e.ports[0]);
});
